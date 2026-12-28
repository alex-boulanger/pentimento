import { useEffect, useState } from 'react'
import { useLocation, useMatch, useNavigate } from 'react-router'
import { kinds, registry, type Kind } from '@pentimento/composition'

export const refineUrl = (kind: Kind) => '/refine/' + kind

export function useStudioRoute(hasFile: boolean) {
  const location = useLocation()
  const navigate = useNavigate()
  const match = useMatch('/refine/:kind')
  const gallery = useMatch('/explore')
  const home = useMatch('/')
  const index = kinds.findIndex(kind => kind === match?.params.kind)
  const selected = hasFile && index >= 0 ? index : null
  const importing = !!home || !hasFile
  const redirect = !home && !hasFile ? '/' :
    !home && !gallery && index < 0 ? '/explore' : null

  // Keep manual analysis overrides local to the current history entry.
  const [override, setOverride] = useState<{ key: string; value: number }>()
  const resolution = selected === null ? 768 : override?.key === location.key ? override.value : 3072
  const title = importing ? 'Import' : selected === null ? 'Explore' : registry[kinds[selected]].name
  useEffect(() => {
    document.title = title + ' · Pentimento'
  }, [title])

  return {
    selected, importing, redirect, resolution, navigate,
    setResolution: (value: number) => setOverride({ key: location.key, value }),
  }
}
