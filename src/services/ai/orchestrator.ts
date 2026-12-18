import { ExtractedNotice } from '@/schemas/notice'
import { KbChunk } from '@/schemas/kb'
import { ModelProviderName } from './types'
import { GeminiProvider } from './geminiProvider'
import { GroqProvider } from './groqProvider'
import { CircuitBreaker } from './circuitBreaker'
import { GroundingValidator, GroundingValidationResult } from './groundingValidator'
import {
  extractWithRules,
  crossCheckExtractions,
  DiscrepancyFlag,
} from '@/services/extract/ruleBasedExtract'

import { getNoticeTypeDesc, getSuggestedDocuments } from '@/domain/noticeMetadata'

export interface OrchestrationResult {
  notice: ExtractedNotice
  providerUsed: ModelProviderName
  modelName: string
  latencyMs: number
  discrepancyFlags: DiscrepancyFlag[]
  grounding: GroundingValidationResult
}

function buildDeadlineNote(notice: ExtractedNotice, language: 'en' | 'hi' | 'bn'): string {
  if (!notice.isReceiptBased || notice.serviceDate) return ''
  const days = notice.replyDaysAllowed ?? '?'
  if (language === 'hi') {
    return `\n\nमहत्वपूर्ण समय सीमा: उत्तर देने की अवधि (${days} दिन) नोटिस प्राप्त होने (receipt) की तारीख से शुरू होती है, नोटिस जारी होने की तारीख से नहीं। कृपया अपने नोटिस की वास्तविक प्राप्ति तिथि जांचें।`
  }
  if (language === 'bn') {
    return `\n\nগুরুত্বপূর্ণ সময়সীমা: জবাব দাখিলের মেয়াদ (${days} দিন) নোটিশ প্রাপ্তির (receipt) তারিখ থেকে শুরু হয়, নোটিশ জারির তারিখ থেকে নয়। অনুগ্রহ করে আপনার নোটিশ প্রাপ্তির সঠিক তারিখ দেখে নিন।`
  }
  return `\n\nImportant Deadline Notice: The reply period (${days} days) runs from the date of receipt of this notice, not the notice issue date. Because the date of receipt is not recorded on the notice, please check your actual date of receipt.`
}

export class AiOrchestrator {
  private gemini?: GeminiProvider
  private groq?: GroqProvider
  private geminiBreaker = new CircuitBreaker()
  private groqBreaker = new CircuitBreaker()
  private groundingValidator: GroundingValidator

  constructor(options: { geminiApiKey?: string; groqApiKey?: string; kbChunks: KbChunk[] }) {
    if (options.geminiApiKey) {
      this.gemini = new GeminiProvider(options.geminiApiKey)
    }
    if (options.groqApiKey) {
      this.groq = new GroqProvider(options.groqApiKey)
    }
    this.groundingValidator = new GroundingValidator(options.kbChunks)
  }

  public async extractNoticeFacts(
    noticeText: string,
    signal?: AbortSignal
  ): Promise<OrchestrationResult> {
    const startTime = Date.now()
    const ruleExtracted = extractWithRules(noticeText)

    // 1. Try Gemini
    if (!signal?.aborted && this.gemini && this.geminiBreaker.isAvailable()) {
      try {
        const notice = await this.gemini.extractNotice(noticeText, { signal })
        this.geminiBreaker.recordSuccess()
        return this.buildResult(notice, 'GEMINI', this.gemini.modelId, startTime, ruleExtracted)
      } catch {
        this.geminiBreaker.recordFailure()
      }
    }

    // 2. Try Groq
    if (!signal?.aborted && this.groq && this.groqBreaker.isAvailable()) {
      try {
        const notice = await this.groq.extractNotice(noticeText, { signal })
        this.groqBreaker.recordSuccess()
        return this.buildResult(notice, 'GROQ', this.groq.modelId, startTime, ruleExtracted)
      } catch {
        this.groqBreaker.recordFailure()
      }
    }

    // 3. Deterministic rule-based fallback
    const fallbackNotice = this.convertRuleToExtractedNotice(ruleExtracted)
    return this.buildResult(
      fallbackNotice,
      'RULE_BASED_FALLBACK',
      'deterministic-v1',
      startTime,
      ruleExtracted
    )
  }

  private convertRuleToExtractedNotice(r: ReturnType<typeof extractWithRules>): ExtractedNotice {
    return {
      noticeType: r.detectedNoticeType,
      noticeTypeDescription: getNoticeTypeDesc(r.detectedNoticeType),
      issuingAuthority: r.details.authority,
      taxpayerGstin: r.detectedGstin,
      taxpayerTradeName: r.details.name,
      noticeReferenceNumber: r.detectedDinOrRef ?? r.details.reference,
      noticeDate: r.issueDate,
      serviceDate: r.detectedServiceDate,
      taxPeriod: r.details.period,
      sectionsCited: r.detectedSections,
      rulesCited: r.detectedRules,
      formsCited: r.detectedForms,
      taxDemand: r.detectedTaxAmount,
      interestDemand: r.detectedInterestAmount,
      penaltyDemand: r.detectedPenaltyAmount,
      otherDemand: r.detectedOtherAmount,
      totalStatedDemand: r.detectedTotalAmount,
      amountSources: r.sources,
      replyDeadlineDate: r.detectedExplicitDeadline,
      deadlinePhrase: r.deadlinePhrase,
      relativeDeadlinePhrase: r.relativeDeadlinePhrase,
      replyDaysAllowed: r.replyDaysAllowed,
      isReceiptBased: r.isReceiptBased,
      hasConflictingDeadlines: r.hasConflictingDeadlines,
      hasInvalidDeadlineDate: r.hasInvalidDeadlineDate,
      documentsRequested: r.details.documents ? [r.details.documents] : [],
      suggestedDocuments: getSuggestedDocuments(r.detectedNoticeType),
      statedGrounds: r.details.grounds ? [r.details.grounds] : [],
      fraudStatus: r.hasFraudAllegations ? 'alleged' : r.deniedFraud ? 'denied' : 'unknown',
      allegationsOfFraudOrWilfulSuppression: r.hasFraudAllegations,
      extractionConfidence: null,
    }
  }

  private buildResult(
    notice: ExtractedNotice,
    providerUsed: ModelProviderName,
    modelName: string,
    startTime: number,
    ruleResult: ReturnType<typeof extractWithRules>
  ): OrchestrationResult {
    const discrepancyFlags = crossCheckExtractions(notice, ruleResult)
    const supported =
      providerUsed === 'RULE_BASED_FALLBACK'
        ? notice
        : this.convertRuleToExtractedNotice(ruleResult)
    const grounding = this.groundingValidator.validateNoticeGrounding(supported)

    return {
      notice: supported,
      providerUsed,
      modelName,
      latencyMs: Date.now() - startTime,
      discrepancyFlags,
      grounding,
    }
  }

  public async generateExplanation(
    notice: ExtractedNotice,
    citationsSummary: string,
    language: 'en' | 'hi' | 'bn'
  ): Promise<string> {
    if (this.gemini && this.geminiBreaker.isAvailable()) {
      try {
        const res = await this.gemini.generateExplanation(notice, citationsSummary, language)
        this.geminiBreaker.recordSuccess()
        return res
      } catch {
        this.geminiBreaker.recordFailure()
      }
    }

    if (this.groq && this.groqBreaker.isAvailable()) {
      try {
        const res = await this.groq.generateExplanation(notice, citationsSummary, language)
        this.groqBreaker.recordSuccess()
        return res
      } catch {
        this.groqBreaker.recordFailure()
      }
    }

    return this.buildFallbackExplanation(notice, citationsSummary, language)
  }

  private buildFallbackExplanation(
    notice: ExtractedNotice,
    citationsSummary: string,
    language: 'en' | 'hi' | 'bn'
  ): string {
    const amount =
      notice.totalStatedDemand === null
        ? { en: 'not established', hi: 'अज्ञात', bn: 'অজানা' }[language]
        : `₹${notice.totalStatedDemand.toLocaleString('en-IN')}`
    const plainCitations = notice.sectionsCited.map(s => s).join('\n• ')

    const resolved = notice.resolvedDeadline
    const labels = {
      en: {
        explicit: 'Stated deadline',
        derived: 'Calculated deadline',
        uncertain: 'Deadline uncertain',
      },
      hi: {
        explicit: 'लिखित अंतिम तिथि',
        derived: 'गणना की गई अंतिम तिथि',
        uncertain: 'अंतिम तिथि अनिश्चित',
      },
      bn: {
        explicit: 'লিখিত শেষ তারিখ',
        derived: 'গণনা করা শেষ তারিখ',
        uncertain: 'শেষ তারিখ অনিশ্চিত',
      },
    }
    const conflictNote =
      notice.hasConflictingDeadlines || resolved?.reason === 'conflicting_deadlines'
        ? {
            en: '\nMultiple reply deadlines found. Please verify the applicable date on your notice or consult your CA.',
            hi: '\nनोटिस में एक से अधिक उत्तर तिथियाँ मिली हैं। कृपया अपने नोटिस पर लागू तिथि सत्यापित करें या अपने CA से परामर्श लें।',
            bn: '\nনোটিশে একাধিক জবাবের তারিখ পাওয়া গেছে। অনুগ্রহ করে আপনার নোটিশে প্রযোজ্য তারিখ যাচাই করুন অথবা আপনার CA-র সাথে পরামর্শ করুন।',
          }[language]
        : ''
    const deadlineNote =
      buildDeadlineNote(notice, language) +
      (resolved ? '\n' + labels[language][resolved.status] + ': ' + (resolved.date ?? '—') : '') +
      conflictNote

    if (language === 'hi') {
      return `यह नोटिस ${getNoticeTypeDesc(notice.noticeType, 'hi')} के संबंध में जारी किया गया है। विभाग ने कुल ${amount} की मांग की है। आधिकारिक प्रावधानों के अनुसार कृपया नियत समय सीमा में अपना विधिवत उत्तर प्रस्तुत करें।${deadlineNote}\n\nसमीक्षा एवं कानूनी प्रावधान:\n• ${plainCitations || citationsSummary}`
    }
    if (language === 'bn') {
      return `এই নোটিশটি ${getNoticeTypeDesc(notice.noticeType, 'bn')} সংক্রান্ত। মোট দাবিকৃত অর্থ ${amount}। সরকারি নিয়মাবলী মেনে নির্দিষ্ট সময়সীমার মধ্যে যথাযথ জবাব দাখিল করুন।${deadlineNote}\n\nআইনগত বিধান ও পর্যালোচনা:\n• ${plainCitations || citationsSummary}`
    }
    return `This notice relates to ${notice.noticeTypeDescription}. Total demand stated is ${amount}. In accordance with statutory requirements, a formal submission should be tendered within the allowed reply window.${deadlineNote}\n\nStatutory Context & Review:\n• ${plainCitations || citationsSummary}`
  }
}
