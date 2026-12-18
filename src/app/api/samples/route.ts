import { NextResponse } from 'next/server'
import { getSampleCatalogue } from '@/features/samples/catalogue'

export async function GET() {
  try {
    const catalogue = getSampleCatalogue()
    return NextResponse.json(catalogue, {
      status: 200,
      headers: {
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
      },
    })
  } catch {
    return NextResponse.json(
      { error: 'Unable to load the synthetic notice library right now.' },
      { status: 500 }
    )
  }
}
