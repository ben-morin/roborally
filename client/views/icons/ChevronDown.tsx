// Folds the board page's chat back into its button.
import { Icon } from './Icon.tsx';
import type { IconProps } from './Icon.tsx';

export function ChevronDown(props: IconProps) {
  return (
    <Icon name="chevron-down" {...props}>
      <path d="m6 9 6 6 6-6" />
    </Icon>
  );
}
