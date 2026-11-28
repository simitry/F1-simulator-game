"""Entraîne les quatre profils et exporte les modèles vérifiés pour le navigateur."""

import argparse
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import onnx
import onnxruntime as ort
import torch
from torch import nn
from torch.nn import functional as F

from ai_training.neural.observations import DRIVERS, FEATURES, LAP_KEYS, OFFSETS_M, SMOOTHING_M, SPLITS, prepare_dataset


SEED = 2024
EPOCHS = 70
BATCH = 256
LAYERS = (len(FEATURES), 48, 24, 3)
OUTPUTS = ("predictions", "normalized", "hidden_1", "hidden_2")
TARGETS = ["speed_mps", "throttle", "brake"]
ROOT = Path(__file__).resolve().parents[2]


class DriverNetwork(nn.Module):
    def __init__(self, train: torch.Tensor):
        super().__init__()
        self.register_buffer("mean", train.mean(dim=0))
        self.register_buffer("scale", train.std(dim=0, unbiased=False).clamp_min(1e-5))
        self.register_buffer("output_scale", torch.tensor([105.0, 1.0, 1.0]))
        self.input = nn.Linear(LAYERS[0], LAYERS[1])
        self.hidden = nn.Linear(LAYERS[1], LAYERS[2])
        self.output = nn.Linear(LAYERS[2], LAYERS[3])

    def features(self, values: torch.Tensor):
        normalized = (values - self.mean) / self.scale
        first = F.relu(self.input(normalized))
        second = F.relu(self.hidden(first))
        return self.output(second), normalized, first, second

    def forward(self, values: torch.Tensor):
        logits, normalized, first, second = self.features(values)
        return torch.sigmoid(logits) * self.output_scale, normalized, first, second


def objective(model: DriverNetwork, x: torch.Tensor, y: torch.Tensor) -> torch.Tensor:
    logits, *_ = model.features(x)
    speed = F.smooth_l1_loss(logits[:, 0].sigmoid(), y[:, 0] / 105, beta=0.08)
    throttle = F.smooth_l1_loss(logits[:, 1].sigmoid(), y[:, 1], beta=0.10)
    brake = F.binary_cross_entropy_with_logits(logits[:, 2], y[:, 2], pos_weight=x.new_tensor(2.5))
    return 3 * speed + throttle + 0.32 * brake


def fit(train_x, train_y, valid_x, valid_y) -> tuple[DriverNetwork, int]:
    torch.manual_seed(SEED)
    rng = torch.Generator().manual_seed(SEED)
    model = DriverNetwork(train_x)
    optimizer = torch.optim.AdamW(model.parameters(), lr=0.002, weight_decay=0.002)
    best_loss = float("inf")
    for epoch in range(1, EPOCHS + 1):
        for indices in torch.randperm(len(train_x), generator=rng).split(BATCH):
            optimizer.zero_grad(set_to_none=True)
            objective(model, train_x[indices], train_y[indices]).backward()
            optimizer.step()
        with torch.no_grad():
            loss = float(objective(model, valid_x, valid_y))
        if loss < best_loss:
            best_loss = loss
            best_epoch = epoch
            best_state = {key: value.detach().clone() for key, value in model.state_dict().items()}
    model.load_state_dict(best_state)
    return model.eval(), best_epoch


def classification(actual: np.ndarray, predicted: np.ndarray) -> dict:
    tp = int(np.count_nonzero(actual & predicted))
    fp = int(np.count_nonzero(~actual & predicted))
    fn = int(np.count_nonzero(actual & ~predicted))
    tn = len(actual) - tp - fp - fn
    return {
        "precision": tp / max(1, tp + fp),
        "recall": tp / max(1, tp + fn),
        "f1": 2 * tp / max(1, 2 * tp + fp + fn),
        "accuracy": (tp + tn) / len(actual),
    }


def metrics(actual: np.ndarray, prediction: np.ndarray, threshold: float) -> dict:
    absolute = np.abs(prediction - actual).mean(axis=0)
    fast = actual[:, 0] * 3.6 >= 200
    fast_error = np.abs(prediction[fast, 0] - actual[fast, 0]) * 3.6
    return {
        "speed_mae_kmh": round(float(absolute[0]) * 3.6, 3),
        "speed_above_200_mae_kmh": round(float(fast_error.mean()), 3) if fast.any() else None,
        "throttle_mae_pct": round(float(absolute[1]) * 100, 3),
        "brake": {key: round(value, 4) for key, value in
                  classification(actual[:, 2] > 0.5, prediction[:, 2] >= threshold).items()},
    }


def describe(rows) -> dict:
    return {
        "samples": len(rows),
        "laps": len(rows[LAP_KEYS].drop_duplicates()),
        "speed_kmh_quantiles": np.round(np.quantile(rows["speed_mps"] * 3.6, [0.1, 0.5, 0.9]), 2).tolist(),
        "mean_throttle_pct": round(float(rows["throttle_pct"].mean()), 2),
        "braking_fraction": round(float(rows["brake"].mean()), 4),
    }


def export_model(model: DriverNetwork, path: Path, inputs: torch.Tensor) -> dict:
    torch.onnx.export(
        model, (inputs[:2],), path, input_names=["observations"], output_names=list(OUTPUTS),
        dynamic_axes={name: {0: "samples"} for name in ("observations", *OUTPUTS)},
        dynamo=False, opset_version=17, external_data=False, verbose=False,
    )
    onnx.checker.check_model(str(path))
    sample = inputs[::max(1, len(inputs) // 128)].contiguous()
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    session = ort.InferenceSession(str(path), sess_options=options, providers=["CPUExecutionProvider"])
    exported = session.run(list(OUTPUTS), {"observations": sample.numpy()})
    with torch.inference_mode():
        expected = model(sample)
    errors = {}
    for name, reference, actual in zip(OUTPUTS, expected, exported, strict=True):
        np.testing.assert_allclose(reference.numpy(), actual, rtol=2e-5, atol=2e-5)
        errors[name] = float(np.max(np.abs(reference.numpy() - actual)))
    return {
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
        "sample_count": len(sample),
        "max_error": errors,
        "check": {"observations": sample[0].tolist(), "predictions": expected[0][0].tolist()},
    }


def train_driver(rows, path: Path) -> dict:
    splits = {name: rows.loc[rows["split"] == name] for name in SPLITS}
    if any(len(values) < 100 for values in splits.values()):
        raise ValueError("Chaque partition doit contenir au moins 100 observations.")
    tensors = {
        name: (torch.tensor(values[list(FEATURES)].to_numpy(), dtype=torch.float32),
               torch.tensor(values[TARGETS].to_numpy(), dtype=torch.float32))
        for name, values in splits.items()
    }
    model, epoch = fit(*tensors["train"], *tensors["validation"])
    with torch.inference_mode():
        predictions = {name: model(x)[0].numpy() for name, (x, _) in tensors.items()}

    valid_actual = tensors["validation"][1].numpy()[:, 2] > 0.5
    threshold = max(
        (value / 100 for value in range(20, 81)),
        key=lambda value: classification(valid_actual, predictions["validation"][:, 2] >= value)["f1"],
    )
    observed = tensors["train"][1].numpy()
    baseline = np.array([np.median(observed[:, 0]), np.median(observed[:, 1]), observed[:, 2].mean()])
    evaluation = {}
    for name, (_, y) in tensors.items():
        actual = y.numpy()
        evaluation[name] = {
            "model": metrics(actual, predictions[name], threshold),
            "baseline": metrics(actual, np.broadcast_to(baseline, actual.shape), 0.5),
        }

    return {
        "selected_epoch": epoch, "brake_threshold": threshold, "evaluation": evaluation,
        "profile": {name: describe(values) for name, values in splits.items()},
        "normalization": {
            "mean": model.mean.tolist(), "scale": model.scale.tolist(),
            "min": tensors["train"][0].amin(dim=0).tolist(), "max": tensors["train"][0].amax(dim=0).tolist(),
        },
        "layers": [
            {"weights": np.round(layer.weight.detach().numpy().astype(float), 6).tolist(),
             "bias": np.round(layer.bias.detach().numpy().astype(float), 6).tolist()}
            for layer in (model.input, model.hidden, model.output)
        ],
        "onnx": export_model(model, path, tensors["test"][0]),
    }


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--dataset", type=Path, required=True)
    cli.add_argument("--output", type=Path, default=ROOT / "frontend/src/physics/models")
    args = cli.parse_args()
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    observations, provenance = prepare_dataset(args.dataset, ROOT / "data/circuits")
    print(json.dumps(provenance, ensure_ascii=False), flush=True)
    report = {
        "schema_version": 1, **provenance, "splits": SPLITS, "seed": SEED, "architecture": LAYERS,
        "units": ["m/s", "fraction", "score binaire"], "features": FEATURES,
        "offsets_m": OFFSETS_M, "smoothing_m": SMOOTHING_M, "models": {},
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=args.output.parent) as temporary:
        staged = Path(temporary)
        for driver in DRIVERS:
            report["models"][driver] = train_driver(
                observations.loc[observations["driver_code"] == driver], staged / f"{driver}.onnx",
            )
            results = report["models"][driver]["evaluation"]
            print(f"{driver} · validation {results['validation']['model']} · test {results['test']['model']}", flush=True)
        (staged / "manifest.json").write_text(
            json.dumps(report, ensure_ascii=False, allow_nan=False, separators=(",", ":")) + "\n",
            encoding="utf-8", newline="\n",
        )
        args.output.mkdir(parents=True, exist_ok=True)
        for path in [*sorted(staged.glob("*.onnx")), staged / "manifest.json"]:
            destination = args.output / path.name
            pending = destination.with_suffix(destination.suffix + ".tmp")
            pending.write_bytes(path.read_bytes())
            pending.replace(destination)


if __name__ == "__main__":
    main()
