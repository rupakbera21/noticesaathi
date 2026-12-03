import type { ScanErrorCode, ScanLanguage } from './model'
import type { FieldKey } from './review'

const en = {
  upload: 'Upload a PDF or photo',
  clear: 'Remove file',
  cancel: 'Cancel',
  retry: 'Read again',
  rotate: 'Rotate 90° and retry',
  scanPage: 'Try reading this page as an image',
  help: 'Keep the whole notice visible. PDF, JPEG, PNG, WebP or TXT; up to 10 MB and 10 PDF pages.',
  privacy:
    'Files are read on your device. OCR may first download its language files from NoticeSaathi.',
  language: 'Reading language',
  opening: 'Opening file…',
  languageProgress: 'Preparing OCR language files…',
  reading: 'Reading page',
  reviewStage: 'Finding important details…',
  title: 'Check these important details',
  instruction:
    'Photos and scans can misread numbers or words. Check the highlighted details before continuing.',
  page: 'Page',
  source: 'Source preview',
  matched: 'Found in document',
  check: 'Please check',
  missing: 'Not found',
  corrected: 'Edited',
  view: 'View on page',
  notStated: 'Not stated',
  useDigital: 'Use digital PDF text',
  digitalHelp:
    'This PDF contains usable digital text. Using unedited text continues to the existing analysis form; analysis sends the text to our server.',
  gated:
    'AI analysis of scanned or edited notices is not available until guided privacy masking is connected. You can review and correct the text on this device.',
  allText: 'View or edit all extracted text',
  original: 'Show original extracted text',
  noText:
    'We couldn’t read enough of this page. Try a sharper image, rotate and retry, or type the text manually below.',
  noBox: 'No reliable visual highlight is available. Use the source excerpt and page number.',
  lowConfidence: 'Some readings are uncertain. Compare them with the original.',
  layout: 'Check tables and columns against the source; reading order may differ from the notice.',
  conflict: 'Multiple different values',
  ambiguous: 'Ambiguous date format',
  amount: 'Check number format',
  sum: 'Itemized amounts do not add up to the stated total. Compare them with the source.',
  receipt:
    'A reply period depends on receipt or service. No starting date was found; no deadline was inferred.',
  acknowledge: 'I checked the flagged details or left them unknown.',
  zoom: 'Preview zoom',
  long: 'This text is over 25,000 characters. Use the full-text editor to shorten it before future analysis.',
}
const labels: Record<FieldKey, string> = {
  form: 'Notice form',
  issue: 'Issue date',
  receipt: 'Receipt or service date',
  deadline: 'Explicit reply deadline',
  period: 'Reply period and starting point',
  taxPeriod: 'Tax period',
  tax: 'Tax demand',
  interest: 'Interest',
  penalty: 'Penalty',
  charges: 'Other charges',
  total: 'Total stated demand',
  citation: 'Sections and rules',
  allegation: 'Allegations and grounds',
  action: 'Required actions',
  documents: 'Requested documents',
}
const errors: Record<ScanErrorCode, string> = {
  empty: 'The file is empty.',
  large: 'Choose a file no larger than 10 MB.',
  unsupported: 'Choose a PDF, JPEG, PNG, WebP or UTF-8 TXT file.',
  pixels: 'This photo is too large to process safely. Reduce its dimensions and try again.',
  corrupt: 'This file could not be opened. Try another copy or paste the text.',
  password: 'Open the PDF with its password and save an unlocked copy, or paste the text.',
  pages: 'Choose a PDF with 10 pages or fewer.',
  unreadable: 'We couldn’t read enough of this notice. Try a clearer file or paste the text.',
  engine: 'Reading could not finish. Retry after checking your connection, or paste the text.',
}
type Strings = Record<keyof typeof en, string>
const hi: Strings = {
  upload: 'PDF या फ़ोटो अपलोड करें',
  clear: 'फ़ाइल हटाएँ',
  cancel: 'रद्द करें',
  retry: 'फिर पढ़ें',
  rotate: '90° घुमाएँ और फिर पढ़ें',
  scanPage: 'इस पृष्ठ को चित्र की तरह पढ़ें',
  help: 'पूरा नोटिस दिखना चाहिए। PDF, JPEG, PNG, WebP या TXT; अधिकतम 10 MB और 10 PDF पृष्ठ।',
  privacy:
    'फ़ाइल आपके डिवाइस पर पढ़ी जाती है। OCR पहली बार NoticeSaathi से भाषा फ़ाइलें डाउनलोड कर सकता है।',
  language: 'पढ़ने की भाषा',
  opening: 'फ़ाइल खोली जा रही है…',
  languageProgress: 'OCR भाषा फ़ाइलें तैयार हो रही हैं…',
  reading: 'पृष्ठ पढ़ा जा रहा है',
  reviewStage: 'ज़रूरी जानकारी खोजी जा रही है…',
  title: 'ज़रूरी जानकारी जाँचें',
  instruction: 'स्कैन या फ़ोटो में अंक या शब्द गलत पढ़े जा सकते हैं। आगे बढ़ने से पहले इन्हें जाँचें।',
  page: 'पृष्ठ',
  source: 'मूल पृष्ठ',
  matched: 'दस्तावेज़ में मिला',
  check: 'कृपया जाँचें',
  missing: 'नहीं मिला',
  corrected: 'बदला गया',
  view: 'पृष्ठ पर देखें',
  notStated: 'नहीं दिया गया',
  useDigital: 'डिजिटल PDF का पाठ इस्तेमाल करें',
  digitalHelp:
    'इस PDF में डिजिटल पाठ है। बिना बदलाव वाला पाठ पुराने विश्लेषण फ़ॉर्म में जाएगा; विश्लेषण में पाठ हमारे सर्वर पर भेजा जाता है।',
  gated:
    'गोपनीयता मास्किंग जुड़ने तक स्कैन या संपादित नोटिस का AI विश्लेषण उपलब्ध नहीं है। आप इस डिवाइस पर पाठ जाँच और सुधार सकते हैं।',
  allText: 'निकाला गया सारा पाठ देखें या बदलें',
  original: 'मूल निकाला गया पाठ दिखाएँ',
  noText: 'यह पृष्ठ साफ़ नहीं पढ़ा जा सका। साफ़ फ़ोटो लें, घुमाकर फिर पढ़ें या नीचे पाठ लिखें।',
  noBox: 'सटीक हाइलाइट नहीं है। दिए गए अंश और पृष्ठ संख्या का उपयोग करें।',
  lowConfidence: 'कुछ पाठ स्पष्ट नहीं है। मूल से मिलाकर देखें।',
  layout: 'तालिकाएँ और कॉलम मूल से मिलाएँ; पढ़ने का क्रम अलग हो सकता है।',
  conflict: 'एक से ज़्यादा अलग मान',
  ambiguous: 'तारीख का फ़ॉर्मैट अस्पष्ट',
  amount: 'राशि का फ़ॉर्मैट जाँचें',
  sum: 'अलग-अलग राशियों का योग बताए गए कुल से नहीं मिलता। मूल नोटिस देखें।',
  receipt:
    'जवाब की अवधि प्राप्ति या तामील पर निर्भर है। शुरुआती तारीख नहीं मिली; अंतिम तारीख का अनुमान नहीं लगाया गया।',
  acknowledge: 'मैंने चिह्नित बातें जाँची हैं या अज्ञात छोड़ी हैं।',
  zoom: 'पृष्ठ का ज़ूम',
  long: 'पाठ 25,000 अक्षरों से अधिक है। भविष्य के विश्लेषण के लिए संपादक में इसे छोटा करें।',
}
const bn: Strings = {
  upload: 'PDF বা ছবি আপলোড করুন',
  clear: 'ফাইল সরান',
  cancel: 'বাতিল করুন',
  retry: 'আবার পড়ুন',
  rotate: '৯০° ঘুরিয়ে আবার পড়ুন',
  scanPage: 'এই পৃষ্ঠাটি ছবি হিসেবে পড়ুন',
  help: 'পুরো নোটিশটি দৃশ্যমান রাখুন। PDF, JPEG, PNG, WebP বা TXT; সর্বোচ্চ ১০ MB ও ১০ PDF পৃষ্ঠা।',
  privacy:
    'ফাইলটি আপনার ডিভাইসেই পড়া হয়। OCR প্রথমবার NoticeSaathi থেকে ভাষার ফাইল ডাউনলোড করতে পারে।',
  language: 'পড়ার ভাষা',
  opening: 'ফাইল খোলা হচ্ছে…',
  languageProgress: 'OCR ভাষার ফাইল প্রস্তুত হচ্ছে…',
  reading: 'পৃষ্ঠা পড়া হচ্ছে',
  reviewStage: 'গুরুত্বপূর্ণ তথ্য খোঁজা হচ্ছে…',
  title: 'গুরুত্বপূর্ণ তথ্য যাচাই করুন',
  instruction: 'স্ক্যান বা ছবির সংখ্যা বা শব্দ ভুল পড়তে পারে। এগোনোর আগে চিহ্নিত তথ্য মিলিয়ে দেখুন।',
  page: 'পৃষ্ঠা',
  source: 'মূল পৃষ্ঠা',
  matched: 'নথিতে পাওয়া গেছে',
  check: 'মিলিয়ে দেখুন',
  missing: 'পাওয়া যায়নি',
  corrected: 'সম্পাদিত',
  view: 'পৃষ্ঠায় দেখুন',
  notStated: 'উল্লেখ নেই',
  useDigital: 'ডিজিটাল PDF-এর লেখা ব্যবহার করুন',
  digitalHelp:
    'PDF-তে ডিজিটাল লেখা আছে। অপরিবর্তিত লেখা আগের বিশ্লেষণ ফর্মে যাবে; বিশ্লেষণের সময় লেখা সার্ভারে পাঠানো হয়।',
  gated:
    'গোপনীয়তা মাস্কিং যুক্ত না হওয়া পর্যন্ত স্ক্যান বা সম্পাদিত নোটিশের AI বিশ্লেষণ বন্ধ থাকবে। এই ডিভাইসে লেখা যাচাই ও সংশোধন করা যায়।',
  allText: 'উদ্ধার করা সব লেখা দেখুন বা সম্পাদনা করুন',
  original: 'মূল উদ্ধার করা লেখা দেখান',
  noText: 'এই পৃষ্ঠা যথেষ্ট পরিষ্কার নয়। আরও স্পষ্ট ছবি চেষ্টা করুন, ছবি ঘোরান বা নিচে লেখা লিখুন।',
  noBox: 'নির্ভরযোগ্য হাইলাইট নেই। উদ্ধৃতি ও পৃষ্ঠা নম্বর ব্যবহার করুন।',
  lowConfidence: 'কিছু লেখা অস্পষ্ট। মূল নথির সঙ্গে মিলিয়ে দেখুন।',
  layout: 'টেবিল ও কলাম মূল নথির সঙ্গে মিলিয়ে দেখুন; লেখার ক্রম বদলাতে পারে।',
  conflict: 'একাধিক ভিন্ন মান',
  ambiguous: 'তারিখের ফরম্যাট অস্পষ্ট',
  amount: 'সংখ্যার ফরম্যাট পরীক্ষা করুন',
  sum: 'অংশগুলির যোগফল উল্লেখিত মোটের সঙ্গে মেলে না। মূল নথি দেখুন।',
  receipt:
    'উত্তরের সময় গণনা নোটিশ প্রাপ্তির পর শুরু হয়। শুরুর তারিখ পাওয়া যায়নি, তাই শেষ তারিখ অনুমান করা হয়নি।',
  acknowledge: 'চিহ্নিত তথ্য মিলিয়েছি বা অজানা রেখেছি।',
  zoom: 'পৃষ্ঠার জুম',
  long: 'লেখা ২৫,০০০ অক্ষরের বেশি। ভবিষ্যৎ বিশ্লেষণের আগে সম্পাদক দিয়ে ছোট করুন।',
}
const fieldsHi = [
  'नोटिस फ़ॉर्म',
  'जारी करने की तारीख',
  'प्राप्ति या तामील की तारीख',
  'जवाब की अंतिम तारीख',
  'जवाब की अवधि और शुरुआत',
  'कर अवधि',
  'कर की माँग',
  'ब्याज',
  'दंड',
  'अन्य शुल्क',
  'बताई गई कुल माँग',
  'धाराएँ और नियम',
  'आरोप और आधार',
  'ज़रूरी कार्रवाई',
  'माँगे गए दस्तावेज़',
]
const fieldsBn = [
  'নোটিশের ফর্ম',
  'জারির তারিখ',
  'প্রাপ্তি বা তামিলের তারিখ',
  'উত্তরের শেষ তারিখ',
  'উত্তরের সময়সীমা ও শুরুর তারিখ',
  'কর মেয়াদ',
  'কর দাবি',
  'সুদ',
  'জরিমানা',
  'অন্যান্য চার্জ',
  'উল্লেখিত মোট দাবি',
  'ধারা ও বিধি',
  'অভিযোগ ও কারণ',
  'প্রয়োজনীয় পদক্ষেপ',
  'চাওয়া নথি',
]
const errHi = [
  'फ़ाइल खाली है।',
  '10 MB तक की फ़ाइल चुनें।',
  'PDF, JPEG, PNG, WebP या UTF-8 TXT चुनें।',
  'फ़ोटो छोटी करके फिर कोशिश करें।',
  'फ़ाइल नहीं खुली। दूसरी प्रति चुनें या पाठ चिपकाएँ।',
  'पासवर्ड हटाकर PDF की प्रति सहेजें या पाठ चिपकाएँ।',
  '10 पृष्ठ या उससे कम की PDF चुनें।',
  'नोटिस पढ़ा नहीं जा सका। साफ़ फ़ाइल चुनें या पाठ चिपकाएँ।',
  'पढ़ना पूरा नहीं हुआ। कनेक्शन जाँचें या पाठ चिपकाएँ।',
]
const errBn = [
  'ফাইলটি খালি।',
  '১০ MB বা তার চেয়ে ছোট ফাইল বাছুন।',
  'PDF, JPEG, PNG, WebP বা UTF-8 TXT বাছুন।',
  'ছবির মাপ কমিয়ে আবার চেষ্টা করুন।',
  'ফাইল খোলা যায়নি। অন্য কপি বা লেখা ব্যবহার করুন।',
  'পাসওয়ার্ড সরিয়ে PDF-এর কপি রাখুন বা লেখা পেস্ট করুন।',
  '১০ পৃষ্ঠা বা কমের PDF বাছুন।',
  'নোটিশ পড়া যায়নি। পরিষ্কার ফাইল বা লেখা ব্যবহার করুন।',
  'পড়া শেষ হয়নি। সংযোগ দেখে আবার চেষ্টা করুন বা লেখা পেস্ট করুন।',
]
export const copyFor = (locale: ScanLanguage) => ({ en, hi, bn })[locale]
export const fieldLabel = (locale: ScanLanguage, key: FieldKey) => {
  const index = Object.keys(labels).indexOf(key)
  return (
    (locale === 'hi' ? fieldsHi[index] : locale === 'bn' ? fieldsBn[index] : labels[key]) ??
    labels[key]
  )
}
export const errorLabel = (locale: ScanLanguage, key: ScanErrorCode) => {
  const index = Object.keys(errors).indexOf(key)
  return (
    (locale === 'hi' ? errHi[index] : locale === 'bn' ? errBn[index] : errors[key]) ?? errors[key]
  )
}
