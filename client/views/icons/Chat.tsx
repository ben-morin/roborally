// A speech bubble, on the button that opens the board page's chat.
import { Icon } from './Icon.tsx';
import type { IconProps } from './Icon.tsx';

export function Chat(props: IconProps) {
  return (
    <Icon name="chat" {...props}>
      <path d="M21 12a8 8 0 0 1-8 8H4l2-3.2A8 8 0 1 1 21 12z" />
    </Icon>
  );
}
