// Out of its box: moves the board page's chat to a window of its own.
import { Icon } from './Icon.tsx';
import type { IconProps } from './Icon.tsx';

export function PopOut(props: IconProps) {
  return (
    <Icon name="pop-out" {...props}>
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
    </Icon>
  );
}
