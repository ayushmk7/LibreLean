import Lean
open Lean Elab Meta

structure Hyp where
  name : String
  type : String
  isProp : Bool
  deriving ToJson
structure GoalJ where
  id : String
  tag : String
  hyps : Array Hyp
  target : String
  deriving ToJson
structure Step where
  decl : String
  kind : String
  src : String
  startPos : Nat
  endPos : Nat
  before : Array GoalJ
  after : Array GoalJ
  usesLemmas : Array String
  usesFacts : Array String
  deriving ToJson

def goalJ (g : MVarId) : MetaM GoalJ := g.withContext do
  let mut hs := #[]
  for d in ← getLCtx do
    if d.isImplementationDetail then continue
    hs := hs.push { name := toString d.userName, type := toString (← ppExpr d.type), isProp := ← isProp d.type }
  return { id := toString g.name, tag := toString (← g.getTag), hyps := hs, target := toString (← ppExpr (← instantiateMVars (← g.getType))) }

/-- Theorems and local facts in the proof term this step assigned to goal `g`. -/
def usesOf (g : MVarId) : MetaM (Array String × Array String) := g.withContext do
  let e ← instantiateMVars (.mvar g)
  if e == .mvar g then return (#[], #[])
  let env ← getEnv
  let mut ls := #[]
  for c in e.getUsedConstants do
    if let some (.thmInfo _) := env.find? c then ls := ls.push (toString c)
  let mut fs := #[]
  for d in ← getLCtx do
    if d.isImplementationDetail then continue
    if e.containsFVar d.fvarId then
      if ← isProp d.type then fs := fs.push (toString d.userName)
  return (ls, fs)

partial def walk (src : String) (ctx? : Option ContextInfo) (t : InfoTree) (acc : Array Step) : IO (Array Step) := do
  match t with
  | .context c t => walk src (c.mergeIntoOuter? ctx?) t acc
  | .hole _ => return acc
  | .node i cs =>
    let mut acc := acc
    if let (some ctx, .ofTacticInfo ti) := (ctx?, i) then
      if let some r := ti.stx.getRange? (canonicalOnly := true) then
        let run (m : MetavarContext) (gs : List MVarId) :=
          ({ ctx with mctx := m } : ContextInfo).runMetaM {} (gs.toArray.mapM goalJ)
        let b ← run ti.mctxBefore ti.goalsBefore
        let a ← run ti.mctxAfter ti.goalsAfter
        let us ← ({ ctx with mctx := ti.mctxAfter } : ContextInfo).runMetaM {} (ti.goalsBefore.toArray.mapM usesOf)
        let ls := us.foldl (fun a u => a ++ u.1) #[]
        let fs := us.foldl (fun a u => a ++ u.2) #[]
        acc := acc.push { decl := toString (ctx.parentDecl?.getD .anonymous), kind := toString ti.stx.getKind, src := String.Pos.Raw.extract src r.start r.stop, startPos := r.start.byteIdx, endPos := r.stop.byteIdx, before := b, after := a, usesLemmas := ls, usesFacts := fs }
    for c in cs do acc ← walk src ctx? c acc
    return acc

unsafe def main (args : List String) : IO Unit := do
  initSearchPath (← findSysroot)
  enableInitializersExecution
  let src ← IO.FS.readFile args[0]!
  let ictx := Parser.mkInputContext src args[0]!
  let (h, ps, msgs) ← Parser.parseHeader ictx
  let (env, msgs) ← processHeader h {} msgs ictx
  let st := { Command.mkState env msgs {} with infoState.enabled := true }
  let s ← IO.processCommands ictx ps st
  let mut out := #[]
  for t in s.commandState.infoState.trees do out ← walk src none t out
  IO.println (toJson out).compress
  for m in s.commandState.messages.toList do IO.eprintln (← m.toString)
