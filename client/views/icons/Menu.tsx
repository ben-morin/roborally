// The button that opens a phone's page links.
import { Icon } from './Icon.tsx';
import type { IconProps } from './Icon.tsx';

export function Menu(props: IconProps) {
  return (
    <Icon name="menu" {...props}>
      <path d="M4 6.5h16M4 12h16M4 17.5h16" />
    </Icon>
  );
}
