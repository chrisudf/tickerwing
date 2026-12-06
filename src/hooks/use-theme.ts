import { themeFor, type ThemeColors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useColorConvention } from '@/lib/color-convention';

export function useTheme(): ThemeColors {
  const scheme = useColorScheme();
  const convention = useColorConvention();
  return themeFor(scheme === 'dark' ? 'dark' : 'light', convention);
}
