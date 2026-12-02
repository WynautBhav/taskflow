import { AgingDot } from '../flow/AgingDot';
import { BlockedChip } from '../deps/BlockedChip';

// The one place extra badges join a card's footer row, so features add to their own file, not TaskCard.
export function CardBadges({ task }) {
  return (
    <>
      <AgingDot task={task} />
      <BlockedChip task={task} />
    </>
  );
}
