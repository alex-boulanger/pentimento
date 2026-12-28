import { expose } from 'comlink'
import type { Composition } from '@pentimento/composition'
import { generate, type Analysis } from '@pentimento/engine'

let fields: Analysis
export const tracer = {
  setup(data: Analysis) { fields = data },
  generate(config: Composition) { return generate(fields, config) },
}
expose(tracer)
