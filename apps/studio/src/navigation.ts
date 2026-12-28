import { useEffect, useState } from 'react'
import { useLocation, useMatch, useNavigate } from 'react-router'
import { kinds, registry, type Kind } from '@pentimento/composition'

export type Stage = 'scan' | 'proposals' | 'refine' | 'plot'
export const refineUrl = (kind: Kind) => '/refine/' + kind
export const plotUrl = (kind: Kind) => '/plot/' + kind

export function useStudioRoute(hasFile: boolean) {
  const location = useLocation()
  const navigate = useNavigate()
  const refine = useMatch('/refine/:kind')
  const plot = useMatch('/plot/:kind')
  const proposals = useMatch('/proposals')
  const home = useMatch('/')
  const kind = (refine ?? plot)?.params.kind
  const index = kinds.findIndex(k => k === kind)
  const selected = hasFile && index >= 0 ? index : null
  const stage: Stage = !hasFile || home ? 'scan' : proposals || selected === null ? 'proposals' : plot ? 'plot' : 'refine'
  const redirect = !home && !hasFile ? '/' :
    !home && !proposals && index < 0 ? '/proposals' : null

  // Keep manual analysis overrides local to the current history entry.
  const [override, setOverride] = useState<{ key: string; value: number }>()
  const resolution = selected === null ? 768 : override?.key === location.key ? override.value : 3072
  const title = stage === 'scan' ? 'Scan' : stage === 'proposals' ? 'Proposals'
    : registry[kinds[selected!]].name + (stage === 'plot' ? ' · Plot' : '')
  useEffect(() => {
    document.title = title + ' · Pentimento'
  }, [title])

  return {
    stage, selected, redirect, resolution, navigate,
    setResolution: (value: number) => setOverride({ key: location.key, value }),
  }
}
