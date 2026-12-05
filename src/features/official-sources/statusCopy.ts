import type { SourceCheckStatus } from './serverVerify'

export type UiLanguage = 'en' | 'hi' | 'bn'

export interface StatusUiStrings {
  analysisDetails: string
  processingMethod: string
  rulesOnly: string
  aiAssisted: string
  modelLabel: string
  latencyLabel: string
  transcriptGuidance: string
  unverifiedReference: string
  uncertainDeadline: string
  officialSourcesTitle: string
  checkingSources: string
  privateFactsNote: string
  scopeLabel: string
  retrievedLabel: string
  cachedLabel: string
  liveLabel: string
  savedLabel: string
  openOfficialLink: string
  statusLabels: Record<SourceCheckStatus | 'checking', string>
  matchTypeLabels: Record<'exact' | 'partial' | 'unmatched', string>
}

export const STATUS_UI_COPY: Record<UiLanguage, StatusUiStrings> = {
  en: {
    unverifiedReference: 'Unverified reference',
    analysisDetails: 'Analysis details',
    processingMethod: 'Processing method',
    rulesOnly: 'Deterministic rules',
    aiAssisted: 'Structured extraction + rules',
    modelLabel: 'Engine',
    latencyLabel: 'Duration',
    transcriptGuidance:
      'Extracted from an uploaded document. Verify key figures and dates against each original page.',
    uncertainDeadline:
      'Reply deadline could not be established from the notice text. Confirm the service date and deadline on the GST Portal.',
    officialSourcesTitle: 'Official sources',
    checkingSources: 'Checking official sources…',
    privateFactsNote:
      'Checks statutory identifiers only. Payments, filings, receipt dates, and notice amounts require your own records.',
    scopeLabel: 'Scope',
    retrievedLabel: 'Retrieved',
    cachedLabel: 'Cached public source',
    liveLabel: 'Live official fetch',
    savedLabel: 'Saved public reference',
    openOfficialLink: 'View official source',
    statusLabels: {
      checking: 'Checking official sources…',
      reference_matched: 'Reference matched',
      supporting_passage_found: 'Supporting passage found',
      needs_review: 'Needs review',
      unavailable: 'Sources temporarily unavailable',
      partially_unavailable: 'Some source checks unavailable',
    },
    matchTypeLabels: {
      exact: 'Exact identifier',
      partial: 'Partial match',
      unmatched: 'Not in registry',
    },
  },
  hi: {
    unverifiedReference: 'असत्यापित संदर्भ',
    analysisDetails: 'विश्लेषण विवरण',
    processingMethod: 'प्रोसेसिंग तरीका',
    rulesOnly: 'नियम-आधारित जांच',
    aiAssisted: 'संरचित निष्कर्षण + नियम',
    modelLabel: 'इंजन',
    latencyLabel: 'समय',
    transcriptGuidance:
      'अपलोड किए गए दस्तावेज़ से निकाला गया पाठ। मूल पृष्ठों से राशि और तिथियों का मिलान करें।',
    uncertainDeadline:
      'नोटिस से उत्तर की अंतिम तिथि स्पष्ट नहीं हुई। GST पोर्टल पर सेवा तिथि और समय-सीमा की पुष्टि करें।',
    officialSourcesTitle: 'आधिकारिक स्रोत',
    checkingSources: 'आधिकारिक स्रोतों की जांच हो रही है…',
    privateFactsNote:
      'यह केवल कानूनी धाराओं की जांच है। भुगतान, रिटर्न, प्राप्ति तिथि और राशि की पुष्टि अपने रिकॉर्ड से करें।',
    scopeLabel: 'जांच का दायरा',
    retrievedLabel: 'प्राप्ति तिथि',
    cachedLabel: 'कैश्ड सार्वजनिक स्रोत',
    liveLabel: 'लाइव आधिकारिक स्रोत',
    savedLabel: 'सहेजा गया संदर्भ',
    openOfficialLink: 'आधिकारिक स्रोत देखें',
    statusLabels: {
      checking: 'आधिकारिक स्रोतों की जांच हो रही है…',
      reference_matched: 'संदर्भ मिला',
      supporting_passage_found: 'सहायक अंश मिला',
      needs_review: 'समीक्षा आवश्यक',
      unavailable: 'स्रोत अस्थायी रूप से अनुपलब्ध',
      partially_unavailable: 'कुछ स्रोतों की जांच अनुपलब्ध है',
    },
    matchTypeLabels: {
      exact: 'सटीक पहचान',
      partial: 'आंशिक मिलान',
      unmatched: 'रजिस्ट्री में नहीं',
    },
  },
  bn: {
    unverifiedReference: 'যাচাই করা হয়নি এমন রেফারেন্স',
    analysisDetails: 'বিশ্লেষণের বিবরণ',
    processingMethod: 'প্রসেসিং পদ্ধতি',
    rulesOnly: 'নিয়ম-ভিত্তিক বিশ্লেষণ',
    aiAssisted: 'স্ট্রাকচার্ড এক্সট্র্যাকশন + নিয়ম',
    modelLabel: 'ইঞ্জিন',
    latencyLabel: 'সময়',
    transcriptGuidance: 'আপলোড করা নথি থেকে সংগৃহীত। মূল পৃষ্ঠাগুলোর সাথে অঙ্ক ও তারিখ মিলিয়ে দেখুন।',
    uncertainDeadline:
      'নোটিশ থেকে উত্তরের শেষ তারিখ নিশ্চিত করা যায়নি। GST পোর্টালে প্রাপ্তির তারিখ ও সময়সীমা যাচাই করুন।',
    officialSourcesTitle: 'সরকারি উৎস',
    checkingSources: 'সরকারি উৎস যাচাই করা হচ্ছে…',
    privateFactsNote:
      'শুধুমাত্র আইনি ধারা যাচাই করা হয়। পেমেন্ট, রিটার্ন, প্রাপ্তির তারিখ ও অঙ্ক নিজের নথি থেকে যাচাই করুন।',
    scopeLabel: 'যাচাইয়ের পরিসর',
    retrievedLabel: 'সংগ্রহের তারিখ',
    cachedLabel: 'ক্যাশ করা সরকারি উৎস',
    liveLabel: 'লাইভ সরকারি উৎস',
    savedLabel: 'সংরক্ষিত রেফারেন্স',
    openOfficialLink: 'সরকারি উৎস দেখুন',
    statusLabels: {
      checking: 'সরকারি উৎস যাচাই করা হচ্ছে…',
      reference_matched: 'রেফারেন্স মিলেছে',
      supporting_passage_found: 'সহায়ক অংশ পাওয়া গেছে',
      needs_review: 'পর্যালোচনা প্রয়োজন',
      unavailable: 'উৎস সাময়িকভাবে অনুপলব্ধ',
      partially_unavailable: 'কিছু উৎস যাচাই করা যায়নি',
    },
    matchTypeLabels: {
      exact: 'সঠিক ধারা',
      partial: 'আংশিক মিল',
      unmatched: 'রেজিস্ট্রিতে নেই',
    },
  },
}
