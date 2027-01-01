// A redirect one tick after mount: a lazy route that navigates from its own mount effect has
// the navigation dropped when the destination also suspends, leaving the old page on screen.
import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'

export default function Redirect({ to }) {
  const navigate = useNavigate()
  useEffect(() => {
    const id = setTimeout(() => navigate(to, { replace: true }), 0)
    return () => clearTimeout(id)
  }, [navigate, to])
  return null
}
