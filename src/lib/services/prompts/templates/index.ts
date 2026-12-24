import type { PromptTemplate } from '../types'
import { storyTemplates, turnTemplates } from './narrative'
import { analysisTemplates } from './analysis'
import { memoryTemplates } from './memory'
import { suggestionsTemplates } from './suggestions'
import { generationTemplates } from './generation'
import { wizardTemplates } from './wizard'
import { translationTemplates } from './translation'
import { imageTemplates } from './image'

export const PROMPT_TEMPLATES: PromptTemplate[] = [
  ...storyTemplates,
  ...turnTemplates,
  ...analysisTemplates,
  ...memoryTemplates,
  ...suggestionsTemplates,
  ...generationTemplates,
  ...wizardTemplates,
  ...translationTemplates,
  ...imageTemplates,
]

export { narratorSettingReasons, type NarratorSettingReasons } from './narratorSettingReasons'
export { templateReferencesVariable } from './templateReferences'
export { TURN_DIRECTION_TEMPLATE_ID } from './narrative'
