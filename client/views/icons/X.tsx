// The owner's button that removes a player from the game.
import { Icon } from './Icon.tsx';
import type { IconProps } from './Icon.tsx';

export function X(props: IconProps) {
  return (
    <Icon name="x" strokeWidth={2.5} {...props}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Icon>
  );
}
