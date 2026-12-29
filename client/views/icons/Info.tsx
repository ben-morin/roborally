// The game's own chat lines, shown or, struck through, hidden.
import { Icon } from './Icon.tsx';
import type { IconProps } from './Icon.tsx';

export function Info({ off = false, ...props }: IconProps & { off?: boolean }) {
  return (
    <Icon name={off ? 'info-off' : 'info'} {...props}>
      <path d="M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 11v5M12 7.5v.01" />
      {off && <path d="M4 4l16 16" />}
    </Icon>
  );
}
