import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { App } from './App';

test('indique comment générer le relevé si le graphique local est indisponible', () => {
  const page = renderToStaticMarkup(<App />);

  expect(page).toContain('<h1>F1 Neural Racing Simulator</h1>');
  expect(page).toContain('experiments.plot_monza_openf1');
});

test('affiche le graphique et les résultats fournis par le rapport', () => {
  const page = renderToStaticMarkup(
    <App telemetry={{
      imageUrl: '/telemetry.png',
      source: 'OpenF1',
      drivers: {
        TEST: { name: 'Pilote de test', lap_time_s: 82.5, samples: 220 },
      },
    }} />,
  );

  expect(page).toContain('src="/telemetry.png"');
  expect(page).toContain('OpenF1');
  expect(page).toContain('Pilote de test');
  expect(page).toContain('82,500 s');
  expect(page).toContain('220');
});
