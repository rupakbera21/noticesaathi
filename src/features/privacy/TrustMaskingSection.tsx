import React from 'react'

export function TrustMaskingSection() {
  return (
    <section className="rounded-2xl border p-6 md:p-8 bg-white border-slate-200/90 shadow-sm dark:bg-[#121224] dark:border-[#252542] space-y-3 text-xs text-slate-600 dark:text-gray-400 leading-relaxed">
      <h2 className="text-xl font-bold text-slate-900 dark:text-white">
        Guided Masking: What It Does and Misses
      </h2>
      <p>
        Detection runs in your browser using fixed patterns, without calling an AI service. It
        suggests GSTINs, PANs, email addresses, Indian phone numbers, and labelled names, addresses,
        reference numbers or DINs and bank details.
      </p>
      <p>
        <strong>It can miss details:</strong> names or addresses without a label, signature blocks,
        table layouts, identifiers typed with extra spaces or symbols, and many landline or foreign
        numbers. Read the preview and hide anything else yourself.
      </p>
      <p>
        On our synthetic test set of 24 invented notices with 76 labelled identifiers, automatic
        detection caught 59 (77.6% recall) and 17 remained in the outgoing text until hidden by
        hand. All 59 suggestions matched a labelled identifier. The set is small and written by the
        developers, so it does not predict results on your notice.
      </p>
    </section>
  )
}

export function ProcessingDisclosure() {
  return (
    <>
      <strong>Transparent Processing Disclosure:</strong> Files are read on your device. Correct
      extracted text, then review which details to hide before sending the approved text to our
      application server. Cloud AI processing by Gemini or Groq is optional and requires enabling
      it. Hidden details are restored locally for display. Detection can miss information, so check
      the preview and use manual masking. We do not store persistent taxpayer profiles or notice
      archives in an application database.
    </>
  )
}
