import type { Voice } from '../../orders';
import { serve, sing } from '../../serve';
import * as voices from './voices';

serve((order: Voice) => sing(voices, order));
