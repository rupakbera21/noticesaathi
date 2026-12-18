import { Category } from './types'

const EDGE_START = '(?<![A-Za-z0-9])'
const EDGE_END = '(?![A-Za-z0-9])'

export const GSTIN_PATTERN = new RegExp(
  `${EDGE_START}\\d{2}[ -]?[A-Z]{5}[ -]?\\d{4}[ -]?[A-Z][ -]?[0-9A-Z]Z[0-9A-Z]${EDGE_END}`,
  'gi'
)
export const PAN_PATTERN = new RegExp(
  `${EDGE_START}[A-Z]{5}(?:\\d{4}[A-Z]|-\\d{4}-[A-Z])${EDGE_END}`,
  'gi'
)
export const SPACED_PAN_PATTERN = new RegExp(`${EDGE_START}[A-Z]{5} \\d{4} [A-Z]${EDGE_END}`, 'g')

export const EMAIL_PATTERN =
  /[A-Z0-9._%+-]+(?:[ \t]*@[ \t]*|[ \t]+[[(]at[\])][ \t]+)[A-Z0-9-]+(?:(?:[ \t]*\.[ \t]*|[ \t]+[[(]dot[\])][ \t]+)[A-Z0-9-]+)*(?:[ \t]*\.[ \t]*|[ \t]+[[(]dot[\])][ \t]+)[A-Z]{2,}/gi

/** Mobile numbers: optional +91 / 91 / 0, then 10 digits written solid, 5+5 or 3+3+4. */
export const PHONE_PATTERN =
  /(?<![A-Za-z0-9/.,])(?:\+\s?91[\s-]?|\(\+91\)[\s-]?|91[\s-]|0)?[6-9](?:\d{9}|\d{4}[ -]\d{5}|\d{2}[ -]\d{3}[ -]\d{4})(?![A-Za-z0-9/]|[.,]\d)/g

/** Indian landline with STD code in parentheses, e.g. (022) 4000 0000. */
export const STD_PHONE_PATTERN =
  /(?<![A-Za-z0-9/.,])\(\s?0\d{2,4}\s?\)[ -]?\d{3,4}[ -]?\d{4}(?![A-Za-z0-9/]|[.,]\d)/g

/** International phone numbers with country code (excluding +91 handled by PHONE_PATTERN). */
export const INTL_PHONE_PATTERN =
  /(?<![A-Za-z0-9/.,])\+(?!91\b)\d{1,3}(?:[ -]\d{2,5}){2,4}(?![A-Za-z0-9/]|[.,]\d)/g

/** Text just before a bare number that shows it is something other than a phone number. */
export const NOT_PHONE_CONTEXT =
  /(?:₹|\brs\.?|\binr|invoice|\bbill|challan|\barn\b|e-?way|\bhsn\b|order|amount|turnover|value|\btax\b|total)[^\n\d]{0,16}$/i

export const NAME_LABELS = [
  'legal name(?: of (?:the )?(?:business|taxpayer))?',
  'trade name',
  'name of (?:the )?(?:taxpayer|business|firm|registered person|noticee|proprietor)',
  "(?:taxpayer|business|firm|proprietor)(?:’s|'s)? name",
  'noticee',
  'करदाता का नाम',
  'व्यापार(?:ी)? का नाम',
  'व्यापारिक नाम',
  '(?:कानूनी|विधिक) नाम',
  'फर्म का नाम',
  'করদাতার নাম',
  'ব্যবসার নাম',
  'ব্যবসায়িক নাম',
  'আইনি নাম',
  'প্রতিষ্ঠানের নাম',
]
/** A bare "Name:" label is weaker evidence than the labels above. */
export const WEAK_NAME_LABELS = ['name', 'नाम', 'নাম']

export const ADDRESS_LABELS = [
  '(?:registered |business |office |residential )?address(?: of (?:the )?(?:taxpayer|business|noticee))?',
  '(?:principal|additional) place of business',
  '(?:पंजीकृत |व्यापार का )?पता',
  '(?:নিবন্ধিত |ব্যবসার )?ঠিকানা',
]

export const REFERENCE_LABELS = [
  '(?:notice )?(?:reference|ref)\\.? ?(?:no\\.?|number|id)?',
  'notice (?:no\\.?|number)',
  'din',
  'document identification number',
  'arn',
  'case id',
  '(?:संदर्भ|सन्दर्भ) ?(?:संख्या|सं\\.?|क्रमांक)',
  '(?:রেফারেন্স|সূত্র) ?(?:নম্বর|নং\\.?)',
]

export const BANK_LABELS = [
  '(?:bank )?(?:account|a/c|acct)\\.? ?(?:no\\.?|number)',
  'bank account',
  'ifsc(?: code)?',
  '(?:बैंक )?खाता (?:संख्या|सं\\.?|क्रमांक)',
  '(?:ব্যাংক )?অ্যাকাউন্ট (?:নম্বর|নং\\.?)',
]

export const PHONE_LABELS = [
  '(?:phone|mobile|telephone|tel|contact)\\.? ?(?:no\\.?|number)?',
  '(?:फोन|मोबाइल) ?(?:नंबर|संख्या|सं\\.?)?',
  '(?:ফোন|মোবাইল) ?(?:নম্বর|নং\\.?)?',
]

/** Words that end a labelled value when another field follows on the same line. */
export const NEXT_FIELD =
  /(?:\t|\||;| {3,}|,?\s+(?=(?:GSTIN|PAN|Date|Dated|Reply Deadline|Reply Due Date|Address|E-?mail|Phone|Mobile|Tax Period|Tax Demand|Interest|Penalty|Total)\b))/i

export const CATEGORY_RANK: Record<Category, number> = {
  GSTIN: 0,
  EMAIL: 1,
  PAN: 2,
  BANK: 3,
  REFERENCE: 4,
  PHONE: 5,
  NAME: 6,
  ADDRESS: 7,
  HIDDEN: 8,
}
