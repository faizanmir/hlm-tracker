// Lets React views share one element with the vanilla renderer while tabs move over one at a time.
import type {ReactNode} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {Root} from 'react-dom/client';
import type {Block} from '../model/block';
import {BlockTab} from './BlockTab';
import {CompareTab} from './CompareTab';
import type {CompareTabProps} from './CompareTab';
import type {BlockTabProps} from './BlockTab';
import {EmptyState} from './EmptyState';
import type {EmptyStateProps} from './EmptyState';
import {Rules} from './Rules';
import {TrainDay} from './TrainDay';
import type {TrainDayProps} from './TrainDay';
import {WeekLog} from './WeekLog';
import type {WeekLogProps} from './WeekLog';

export interface SharedView {
  /** Renders node into the element, taking it over from the vanilla renderer if needed. Synchronous. */
  show(node: ReactNode): void;
  /** Unmounts React so the vanilla renderer can write the element's innerHTML again. */
  release(): void;
}

export function sharedView(el: HTMLElement): SharedView {
  let root: Root | null = null;
  return {
    show(node) {
      if (!root) {
        el.innerHTML = '';
        root = createRoot(el);
      }
      const r = root;
      // Synchronous, like the vanilla renderer: code right after a render reads the new DOM.
      flushSync(() => r.render(node));
    },
    release() {
      if (!root) return;
      root.unmount();
      root = null;
    },
  };
}

export const rulesView = (block: Block) => <Rules blockName={block.name} sections={block.plan.sections || []} />;

export const blockView = (props: BlockTabProps) => <BlockTab {...props} />;
export const emptyView = (props: EmptyStateProps) => <EmptyState {...props} />;
export const compareView = (props: CompareTabProps) => <CompareTab {...props} />;
export const weekLogView = (props: WeekLogProps) => <WeekLog {...props} />;
export const trainDayView = (props: TrainDayProps) => <TrainDay {...props} />;
