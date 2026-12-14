// The page's React root, and one factory per view, so src/main.js (plain JavaScript) can build the tree without JSX.
import type {ReactNode} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import type {Block} from '../model/block';
import {BlockTab} from './BlockTab';
import {CompareTab} from './CompareTab';
import type {CompareTabProps} from './CompareTab';
import type {BlockTabProps} from './BlockTab';
import {EmptyState} from './EmptyState';
import type {EmptyStateProps} from './EmptyState';
import {Gate} from './Gate';
import type {GateProps} from './Gate';
import {Profile} from './Profile';
import type {ProfileProps} from './Profile';
import {ChangeBanner} from './ChangeBanner';
import type {PlanChange} from '../model/change';
import {RecordsTab} from './RecordsTab';
import type {RecordsTabProps} from './RecordsTab';
import {RestTimer} from './RestTimer';
import type {RestTimerProps} from './RestTimer';
import {Rules} from './Rules';
import {Shell} from './Shell';
import type {ShellProps} from './Shell';
import {TrainDay} from './TrainDay';
import type {TrainDayProps} from './TrainDay';
import {WeekLog} from './WeekLog';
import type {WeekLogProps} from './WeekLog';

export interface PageRoot {
  /** Renders node into the element. Synchronous: code right after a render reads the new DOM. */
  show(node: ReactNode): void;
}

export function pageRoot(el: HTMLElement): PageRoot {
  const root = createRoot(el);
  return {show: node => flushSync(() => root.render(node))};
}

export const shellView = (props: Omit<ShellProps, 'children'>, content: ReactNode) => <Shell {...props}>{content}</Shell>;
export const gateView = (props: GateProps) => <Gate {...props} />;
export const rulesView = (block: Block) => <Rules blockName={block.name} sections={block.plan.sections || []} />;

export const blockView = (props: BlockTabProps) => <BlockTab {...props} />;
export const emptyView = (props: EmptyStateProps) => <EmptyState {...props} />;
export const compareView = (props: CompareTabProps) => <CompareTab {...props} />;
export const weekLogView = (props: WeekLogProps) => <WeekLog {...props} />;
export const trainDayView = (props: TrainDayProps, change: {change: PlanChange; onDismiss(): void} | null = null) =>
  <>{change && <ChangeBanner {...change} />}<TrainDay {...props} /></>;
export const profileView = (props: ProfileProps) => <Profile {...props} />;
export const recordsView = (props: RecordsTabProps) => <RecordsTab {...props} />;
export const restTimerView = (props: RestTimerProps) => <RestTimer {...props} />;
