// Back into its box, PopOut's opposite: puts the chat's own window back in the game.
import { Icon } from './Icon.tsx';
import type { IconProps } from './Icon.tsx';

export function PopIn(props: IconProps) {
  return (
    <Icon name="pop-in" {...props}>
      <path d="M11 7v6h6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </Icon>
  );
}
