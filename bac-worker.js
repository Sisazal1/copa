// Calcula la simulación fuera del hilo de la pantalla: los toques no se traban mientras tanto.
import { simulate } from './bac.js';

onmessage = (e) => {
  const { key, drinks, profile, fed } = e.data;
  postMessage({ key, sim: simulate(drinks, profile, fed) });
};
