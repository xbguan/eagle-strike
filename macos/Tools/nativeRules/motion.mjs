// A rendered frame can span several combat ticks. lastX only covers the last one.
export function visualBank(p,dt) {
  const bank=p.renderBank ?? 0
  if (dt<=0) return bank
  const speed=(p.x-(p.renderX ?? p.lastX ?? p.x))/dt
  p.renderX=p.x
  const target=.64*Math.tanh(speed/570)
  const rate=Math.abs(target)<Math.abs(bank) && target*bank>=0 ? 8 : 15
  p.renderBank=bank+(target-bank)*(1-Math.exp(-rate*dt))
  return p.renderBank
}
