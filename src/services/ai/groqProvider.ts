import 'groq-sdk/shims/node'
import Groq from 'groq-sdk'
import { AiProvider, ModelProviderName, ProviderCallOptions } from './types'
import {
  ExtractedNotice,
  ExtractedNoticeSchema,
  DraftReply,
  DraftReplySchema,
} from '@/schemas/notice'
import { EXTRACTION_SYSTEM_PROMPT, buildExplanationPrompt, buildReplyDraftPrompt } from './prompts'
import { cleanAndParseJson } from './responseCleaner'
import { withProviderDeadline } from './providerDeadline'

export class GroqProvider implements AiProvider {
  public readonly name: ModelProviderName = 'GROQ'
  public readonly modelId: string
  private client: Groq

  constructor(apiKey: string, modelId: string = 'openai/gpt-oss-120b') {
    this.modelId = modelId
    this.client = new Groq({ apiKey, timeout: 6000, maxRetries: 0 })
  }

  public async extractNotice(
    noticeText: string,
    options?: ProviderCallOptions
  ): Promise<ExtractedNotice> {
    const completion = await withProviderDeadline(
      signal =>
        this.client.chat.completions.create(
          {
            model: this.modelId,
            max_tokens: 2048,
            messages: [
              { role: 'system', content: EXTRACTION_SYSTEM_PROMPT },
              { role: 'user', content: `Analyze this Indian GST Notice:\n\n${noticeText}` },
            ],
            temperature: options?.temperature ?? 0.1,
            response_format: { type: 'json_object' },
          },
          { signal }
        ),
      options
    )

    const content = completion.choices[0]?.message?.content ?? ''
    const parseResult = cleanAndParseJson(content, ExtractedNoticeSchema)
    if (!parseResult.success || !parseResult.data) {
      throw new Error(`Groq notice extraction failed: ${parseResult.error}`)
    }

    return parseResult.data
  }

  public async generateExplanation(
    notice: ExtractedNotice,
    citationsSummary: string,
    language: 'en' | 'hi' | 'bn',
    options?: ProviderCallOptions
  ): Promise<string> {
    const prompt = buildExplanationPrompt(notice, citationsSummary, language)
    const completion = await withProviderDeadline(
      signal =>
        this.client.chat.completions.create(
          {
            model: this.modelId,
            max_tokens: 2048,
            messages: [{ role: 'user', content: prompt }],
            temperature: options?.temperature ?? 0.2,
          },
          { signal }
        ),
      options
    )

    return completion.choices[0]?.message?.content ?? ''
  }

  public async draftReply(
    notice: ExtractedNotice,
    citationsSummary: string,
    userNotes?: string,
    options?: ProviderCallOptions
  ): Promise<DraftReply> {
    const prompt = buildReplyDraftPrompt(notice, citationsSummary, userNotes)
    const completion = await withProviderDeadline(
      signal =>
        this.client.chat.completions.create(
          {
            model: this.modelId,
            max_tokens: 2048,
            messages: [{ role: 'user', content: prompt }],
            temperature: options?.temperature ?? 0.2,
            response_format: { type: 'json_object' },
          },
          { signal }
        ),
      options
    )

    const content = completion.choices[0]?.message?.content ?? ''
    const parseResult = cleanAndParseJson(content, DraftReplySchema)
    if (!parseResult.success || !parseResult.data) {
      throw new Error(`Groq reply draft parsing failed: ${parseResult.error}`)
    }

    return parseResult.data
  }
}
