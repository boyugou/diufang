import * as THREE from 'three';
import { KANG } from '../ground/kang';
import { KangTable } from '../ground/kangtable';
import { lacquer } from '../ground/lacquer';
import { tableHalf } from '../ground/table';
import type { Place } from '../places';
import { kang as props } from '../props/kang';
import { cuts, panes } from '../window';

export const kang: Place = {
  ground: KANG,
  // Indoors the light comes through the paper of the window and what is pasted on it.
  tree: { disc: [0.065, 0.032], crown: panes, branch: cuts },
  props,
  table: {
    half: tableHalf,
    make({ view }, picture) {
      const cut = { kaHalf: { value: new THREE.Vector3() } };
      return new KangTable(view, cut, picture(lacquer(view, cut, true)));
    },
  },
};
