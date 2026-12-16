import { useAuth } from '../contexts/AuthContext'

export function useIsAdmin() {
  const { profile } = useAuth()
  return !!profile?.is_admin
}