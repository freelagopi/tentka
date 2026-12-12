import { useQuery } from '@tanstack/react-query';
import * as authApi from './authApi';

export function useDemoModeStatus() {
  return useQuery({
    queryKey: ['demo-mode-status'],
    queryFn: () => authApi.fetchDemoModeStatus(),
    staleTime: import.meta.env.MODE === 'test' ? 0 : 60_000,
    retry: false,
  });
}
