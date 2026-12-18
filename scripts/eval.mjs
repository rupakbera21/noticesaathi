import { execSync } from 'child_process'
import fs from 'fs'
import path from 'path'

const latestPath = path.join(process.cwd(), 'evals', 'results', 'latest-eval.json')
if (fs.existsSync(latestPath)) fs.unlinkSync(latestPath)

console.log('Running NoticeSaathi Automated Benchmark Evaluation...')
try {
  execSync('npx jest __tests__/integration/evalBenchmark.test.ts', { stdio: 'inherit' })
  if (!fs.existsSync(latestPath)) {
    throw new Error(`Fresh evaluation report was not generated at ${latestPath}`)
  }
  const reportPath = latestPath

  if (fs.existsSync(reportPath)) {
    const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
    const fmt = m => (m ? `${m.matched}/${m.total} (${m.pct ?? 'N/A'}%)` : 'N/A')
    const o = report.overall
    console.log('\n--- EVALUATION BENCHMARK SCORECARD ---')
    console.log(
      `Evaluated Notices : ${report.totalEvaluated} (legacy=${report.splits?.legacy?.count ?? 0}, dev=${report.splits?.dev?.count ?? 0}, heldout=${report.splits?.heldout?.count ?? 0})`
    )
    if (o) {
      console.log(`Notice Type Acc   : ${fmt(o.noticeTypeAccuracy)}`)
      console.log(`Tax Demand Acc    : ${fmt(o.taxAccuracy)}`)
      console.log(`Interest Acc      : ${fmt(o.interestAccuracy)}`)
      console.log(`Penalty Acc       : ${fmt(o.penaltyAccuracy)}`)
      console.log(`Other Demand Acc  : ${fmt(o.otherDemandAccuracy)}`)
      console.log(`Total Stated Acc  : ${fmt(o.totalStatedDemandAccuracy)}`)
      console.log(`Missing vs Zero   : ${fmt(o.missingVsZeroAccuracy)}`)
      console.log(
        `Escalation Acc    : ${fmt(o.escalationAccuracy)} (P=${fmt(o.escalationPrecision)}, R=${fmt(o.escalationRecall)})`
      )
      console.log(
        `Citation Recall   : ${fmt(o.citationRecall)} | Precision: ${fmt(o.citationPrecision)}`
      )
      console.log(`Grounding Rate    : ${o.averageGroundingScorePct}%`)
      console.log(`Deadline Status   : ${fmt(o.deadlineStatusAccuracy)}`)
      console.log(`Explicit Deadline : ${fmt(o.explicitDeadlineAccuracy)}`)
      console.log(`Derived Deadline  : ${fmt(o.derivedDeadlineAccuracy)}`)
      console.log(`Conflict Detect   : ${fmt(o.conflictingDeadlineDetection)}`)
      console.log(`False Confident   : ${o.falseConfidentDeadlines}`)
    }
    console.log(`Detailed report   : ${reportPath}\n`)
  }
} catch (err) {
  const msg = err instanceof Error ? err.message : String(err)
  console.error('Eval failed:', msg)
  process.exit(1)
}
