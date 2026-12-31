/** A map, opened (game/travel/survey.ts): the ground on it, and nothing beyond. */
import { reactive } from 'vue';
import { TILE_M } from '@worldforge/core/local/chunk';
import { background } from '../app/errors';
import type { Item } from '../actors/items/item';
import { Screen } from '../engine/screens';
import { DCELL } from '../game/discovery';
import type { Chart } from '../actors/items/charts';
import type { PlayScreen } from './play';
import ChartView from './views/ChartView.vue';

export class ChartScreen extends Screen {
  readonly view = ChartView;
  popup = true;
  readonly state = reactive({ said: '', version: 0 });
  private cells = new Set<string>();

  constructor(readonly play: PlayScreen, readonly item: Item) {
    super();
    const v = play.session.survey;
    background(v.open(item).then((said) => {
      if (item.chart) this.cells = v.shows(item.chart);
      this.state.said = said;
      this.state.version++;
    }), 'opening a map');
  }
  get chart(): Chart | undefined {
    return this.item.chart;
  }
  /** Cloud over what is not on it. */
  fog(lon: number, lat: number): number {
    const p = this.play.session.travel.frame.fromLL(lon, lat);
    return this.cells.has(`${Math.floor(p[0] / TILE_M / DCELL)},${Math.floor(-p[1] / TILE_M / DCELL)}`) ? 2 : 0;
  }
  key(e: KeyboardEvent): boolean {
    if (e.code !== 'Escape' && e.code !== 'Enter') return false;
    this.close();
    return true;
  }
}
