import Lean
open Lean Elab Meta

structure Hyp where
  name : String
  type : String
  isProp : Bool
  deriving ToJson
structure Step where
  decl : String
  kind : String
  src : String
  startPos : Nat
  endPos : Nat
  before : Array Json
  after : Array Json
  usesLemmas : Array String
  usesFacts : Array String
  deriving ToJson

/-- Most nodes one expression tree may have. Past it, subterms carry only their text. -/
def maxExprNodes : Nat := 256

/-- `head` and explicit `args` of an applied constant or local function; anything else is only `text`.
The state counts nodes, including this one and siblings still to be visited. -/
partial def exprJ (e : Expr) : StateT Nat MetaM Json := do
  let e := e.consumeMData
  let text : String × Json := ("text", toString (← ppExpr e))
  let only := Json.mkObj [text]
  if !e.isApp || e.isAppOf ``OfNat.ofNat then return only
  let fn := e.getAppFn.consumeMData
  let head ← match fn with
    | .const n _ => pure (toString n)
    | .fvar _ =>
      let name := toString (← ppExpr fn)
      -- A local function named like a constant must not be mistaken for it.
      if (← getEnv).contains name.toName then return only
      pure name
    | _ => return only
  let args := e.getAppArgs
  let params := (← getFunInfoNArgs fn args.size).paramInfo
  if params.size != args.size then return only
  let explicit := (args.zip params).filterMap fun (a, p) => if p.isExplicit then some a else none
  if (← get) + explicit.size > maxExprNodes then return only
  modify (· + explicit.size)
  return Json.mkObj [text, ("head", head), ("args", .arr (← explicit.mapM exprJ))]

/-- A goal as JSON; `rich` adds expression trees and hypothesis ids to the original fields. -/
def goalJ (rich : Bool) (g : MVarId) : MetaM Json := g.withContext do
  let tree (e : Expr) : MetaM Json := do (exprJ (← instantiateMVars e)).run' 1
  let mut hs := #[]
  for d in ← getLCtx do
    if d.isImplementationDetail then continue
    let ty ← if rich then instantiateMVars d.type else pure d.type
    let mut h := toJson ({ name := toString d.userName, type := toString (← ppExpr ty), isProp := ← isProp ty } : Hyp)
    if rich then
      h := h.mergeObj (.mkObj [("id", toString d.fvarId.name), ("typeExpr", ← tree d.type)])
    hs := hs.push h
  let target ← instantiateMVars (← g.getType)
  let goal := Json.mkObj [("id", toString g.name), ("tag", toString (← g.getTag)), ("hyps", .arr hs), ("target", toString (← ppExpr target))]
  if rich then return goal.mergeObj (.mkObj [("targetExpr", ← tree target)])
  return goal

/-- Theorems, local facts and those facts' ids in the proof term this step assigned to goal `g`. -/
def usesOf (rich : Bool) (g : MVarId) : MetaM (Array String × Array String × Array String) := g.withContext do
  let e ← instantiateMVars (.mvar g)
  if e == .mvar g then return (#[], #[], #[])
  let env ← getEnv
  let mut ls := #[]
  for c in e.getUsedConstants do
    match env.find? c with
    | some (.thmInfo _) => ls := ls.push (toString c)
    | some (.axiomInfo _) => if rich then ls := ls.push (toString c)
    | _ => pure ()
  let mut fs := #[]
  let mut ids := #[]
  for d in ← getLCtx do
    if d.isImplementationDetail then continue
    if e.containsFVar d.fvarId then
      if ← isProp d.type then
        fs := fs.push (toString d.userName)
        ids := ids.push (toString d.fvarId.name)
  return (ls, fs, ids)

/-- `parent` is the index in `acc` of the nearest enclosing record. -/
partial def walk (rich : Bool) (src : String) (ctx? : Option ContextInfo) (parent : Option Nat) (t : InfoTree) (acc : Array Json) : IO (Array Json) := do
  match t with
  | .context c t => walk rich src (c.mergeIntoOuter? ctx?) parent t acc
  | .hole _ => return acc
  | .node i cs =>
    let mut acc := acc
    let mut inner := parent
    if let (some ctx, .ofTacticInfo ti) := (ctx?, i) then
      if let some r := ti.stx.getRange? (canonicalOnly := true) then
        let run (m : MetavarContext) (gs : List MVarId) :=
          ({ ctx with mctx := m } : ContextInfo).runMetaM {} (gs.toArray.mapM (goalJ rich))
        let b ← run ti.mctxBefore ti.goalsBefore
        let a ← run ti.mctxAfter ti.goalsAfter
        let us ← ({ ctx with mctx := ti.mctxAfter } : ContextInfo).runMetaM {} (ti.goalsBefore.toArray.mapM (usesOf rich))
        let ls := us.foldl (fun a u => a ++ u.1) #[]
        let fs := us.foldl (fun a u => a ++ u.2.1) #[]
        let step : Step := { decl := toString (ctx.parentDecl?.getD .anonymous), kind := toString ti.stx.getKind, src := String.Pos.Raw.extract src r.start r.stop, startPos := r.start.byteIdx, endPos := r.stop.byteIdx, before := b, after := a, usesLemmas := ls, usesFacts := fs }
        inner := some acc.size
        acc := acc.push <| if rich then (toJson step).mergeObj (.mkObj [
          ("parentIndex", toJson parent), ("usesFactIds", toJson (us.foldl (fun a u => a ++ u.2.2) #[]))]) else toJson step
    for c in cs do acc ← walk rich src ctx? inner c acc
    return acc

/-! Statement checks for the same environment and source as the tactic trace. -/
namespace Statement
structure Diag where
  severity : String
  message : String
  line : Nat
  column : Nat
  deriving ToJson
structure DefJ where
  name : String
  body : String
  description : String
  deriving ToJson
structure TheoremJ where
  decl : String
  statement : String
  /-- UTF-8 byte span of the declaration in the source. -/
  range : Array Nat
  axioms : Array String
  directSorry : Bool
  unused : Array String
  contradiction : String
  numberTraps : Array String
  definitions : Array DefJ
  deriving ToJson
structure Report where
  diagnostics : Array Diag
  theorems : Array TheoremJ
  deriving ToJson

def standardAxioms : Array Name := #[``propext, ``Classical.choice, ``Quot.sound]

/-- Heartbeats, not seconds, so the same file always gives the same answer. -/
def probeHeartbeats : Nat := 20000 * 1000

def pp (e : Expr) : MetaM String := return toString (← ppExpr e)

def isAux (n : Name) : Bool := (privateToUserName n).isInternalDetail

/-! ### Probe: used for contradictory hypotheses (9) and nonzero denominators (10) -/

/-- Can `tac` prove `target` from the local context? `true` only if the kernel accepts the proof
and it rests on the standard axioms, so a `sorry`ed simp lemma in the file can't cause a finding. -/
def provedBy (target : Expr) (tac : Syntax) : MetaM Bool := do
  let saved ← saveState
  let attempt : MetaM Bool := withoutModifyingEnv do
    let goal ← mkFreshExprSyntheticOpaqueMVar target
    let rest ← Term.TermElabM.run' <| Tactic.run goal.mvarId! (Tactic.evalTactic tac)
    unless rest.isEmpty do return false
    let xs := (← getLCtx).getFVars
    let value ← instantiateMVars (← mkLambdaFVars xs (← instantiateMVars goal))
    let type ← instantiateMVars (← mkForallFVars xs target)
    if value.hasMVar || value.hasFVar || value.hasSorry then return false
    let name := `_statementCheckProbe
    let levelParams := (collectLevelParams (collectLevelParams {} type) value).params.toList
    addDecl (.thmDecl { name, levelParams, type, value })
    return (← collectAxioms name).all standardAxioms.contains
  let bounded := withCurrHeartbeats <|
    withTheReader Core.Context ({ · with maxHeartbeats := probeHeartbeats }) attempt
  -- Timeouts and recursion limits also count as "not proved".
  let ok ← tryCatchRuntimeEx bounded fun _ => pure false
  saved.restore
  return ok

def proves (target : Expr) : MetaM Bool := do
  let tacs : Array Syntax := #[← `(tactic| omega), ← `(tactic| contradiction), ← `(tactic| simp_all)]
  tacs.anyM (provedBy target ·)

/-- "found" or "inconclusive". Never evidence that the hypotheses are consistent. -/
def contradiction (type : Expr) : MetaM String :=
  forallTelescope type fun xs concl => do
    -- `h → False` states the contradiction openly, so there is nothing to warn about.
    if xs.isEmpty || concl.consumeMData.isConstOf ``False then return "inconclusive"
    return if ← proves (mkConst ``False) then "found" else "inconclusive"

/-! ### Unused hypotheses (8) -/

/-- Inline the helper lemmas Lean split off (`omega` passes them every hypothesis it saw) and drop
`have`s nothing uses, so that merely being passed along doesn't count as use. -/
def inlineAux (value : Expr) : CoreM Expr := do
  let env ← getEnv
  Core.transform value
    (pre := fun e => do
      if let .const c us := e.getAppFn then
        if isAux c && (env.getModuleIdxFor? c).isNone then
          if let some (.thmInfo v) := env.find? c then
            return .visit ((v.value.instantiateLevelParams v.levelParams us).beta e.getAppArgs)
      return .continue)
    (post := fun e => return .done <| match e with
      | .letE _ _ _ b _ => if b.hasLooseBVar 0 then e else b.lowerLooseBVars 1 1
      | _ => e)

/-- Propositional binders that neither the rest of the statement nor the proof term mentions. -/
partial def unusedHyps (type value : Expr) (acc : Array String := #[]) : MetaM (Array String) := do
  match type.consumeMData, value.consumeMData.headBeta with
  | .forallE n d tb bi, .lam n' _ vb _ =>
    withLocalDecl n bi d fun x => do
      let mut acc := acc
      if !tb.hasLooseBVar 0 && !vb.hasLooseBVar 0 && (← isProp d) then
        let shown := if n.hasMacroScopes then n' else n
        acc := acc.push (← if shown.hasMacroScopes || shown.isAnonymous then pp d else pure (toString shown))
      unusedHyps (tb.instantiate1 x) (vb.instantiate1 x) acc
  | type@(.forallE ..), .letE _ _ v b _ => unusedHyps type (b.instantiate1 v) acc
  | _, _ => return acc -- an eta-reduced proof passes the remaining hypotheses on

/-! ### Number traps (10) -/

inductive Op where
  | sub | div | mod | inv

/-- Operation, carrier type (if visible) and the last operands. -/
def numberOp? (e : Expr) : Option (Op × Option Expr × Array Expr) :=
  let args := e.getAppArgs
  let nat := some (mkConst ``Nat)
  let int := some (mkConst ``Int)
  match e.getAppFn.constName? with
  | some ``HSub.hSub => some (.sub, args[0]?, args.extract 4 6)
  | some ``Sub.sub => some (.sub, args[0]?, args.extract 2 4)
  | some ``Nat.sub => some (.sub, nat, args)
  | some ``Nat.pred => some (.sub, nat, args.push (mkNatLit 1))
  | some ``HDiv.hDiv => some (.div, args[0]?, args.extract 4 6)
  | some ``Div.div => some (.div, args[0]?, args.extract 2 4)
  | some ``Nat.div => some (.div, nat, args)
  | some ``Int.tdiv | some ``Int.fdiv | some ``Int.ediv => some (.div, int, args)
  | some ``HMod.hMod => some (.mod, args[0]?, args.extract 4 6)
  | some ``Mod.mod => some (.mod, args[0]?, args.extract 2 4)
  | some ``Nat.mod => some (.mod, nat, args)
  | some ``Int.tmod | some ``Int.fmod | some ``Int.emod => some (.mod, int, args)
  | some ``Inv.inv => some (.inv, args[0]?, args.extract 2 3)
  | _ => none

/-- Is `e ≠ 0` evident here, from its form or from the hypotheses in scope? -/
def nonzero (e : Expr) : MetaM Bool := do
  if let some n := e.nat? <|> e.rawNatLit? then
    -- A numeral such as 3 can still be 0 in other types, for example `Fin 3`.
    if n != 0 && ((← whnfD (← inferType e)).isConstOf ``Nat || (← whnfD (← inferType e)).isConstOf ``Int) then
      return true
  try
    let α ← inferType e
    let zero ← mkAppOptM ``OfNat.ofNat #[α, mkRawNatLit 0, none]
    proves (← mkAppM ``Ne #[e, zero])
  catch _ => return false

def trapsAt (e : Expr) : MetaM (Array String) := do
  let some (op, α?, operands) := numberOp? e | return #[]
  let α? ← α?.mapM fun α => whnfD α
  let isNat := α?.any (·.isConstOf ``Nat)
  let isInt := α?.any (·.isConstOf ``Int)
  let shown ← pp e
  let mut out := #[]
  match op with
  | .sub => if isNat then out := out.push s!"natural-number subtraction stops at 0: {shown}"
  | .div =>
    if isNat then out := out.push s!"natural-number division drops the remainder: {shown}"
    if isInt then out := out.push s!"integer division drops the remainder: {shown}"
  | _ => pure ()
  let denominator? := match op with
    | .sub => none
    | .inv => operands[0]?
    | _ => operands[1]?
  if let some d := denominator? then
    unless ← nonzero d do out := out.push s!"denominator could be zero: {shown}"
  return out

/-- Visit every subterm except proofs and instance arguments, with real local hypotheses in scope. -/
partial def scan (seen : IO.Ref ExprSet) (out : IO.Ref (Array String)) (e : Expr) : MetaM Unit := do
  if (← seen.get).contains e then return
  seen.modify (·.insert e)
  match e with
  | .mdata _ b => scan seen out b
  | .proj _ _ b => scan seen out b
  | .forallE n d b bi | .lam n d b bi =>
    if e.isLambda then if ← isProof e then return
    scan seen out d
    withLocalDecl n bi d fun x => scan seen out (b.instantiate1 x)
  | .letE n t v b _ =>
    scan seen out t
    scan seen out v
    withLetDecl n t v fun x => scan seen out (b.instantiate1 x)
  | .const .. | .app .. =>
    if ← isProof e then return
    for t in ← trapsAt e do
      out.modify fun a => if a.contains t then a else a.push t
    let f := e.getAppFn
    let args := e.getAppArgs
    if args.isEmpty || e.nat?.isSome then return
    unless f.isConst do scan seen out f
    let infos := (← getFunInfoNArgs f args.size).paramInfo
    for h : i in [0:args.size] do
      unless infos[i]?.any (·.isInstImplicit) do scan seen out args[i]
  | _ => return

def traps (e : Expr) : MetaM (Array String) := do
  let out ← IO.mkRef #[]
  scan (← IO.mkRef {}) out e
  out.get

/-! ### Definitions the statement rests on (12) -/

/-- Modules of this project: neither shipped with Lean nor a Lake dependency. -/
def projectModules (env : Environment) : IO NameSet := do
  let sysroot ← IO.FS.realPath (← findSysroot)
  let mut out := {}
  for m in env.header.moduleNames do
    let path := (← IO.FS.realPath (← findOLean m)).toString
    unless path.startsWith sysroot.toString || (path.splitOn "/.lake/packages/").length > 1 do
      out := out.insert m
  return out

def isProjectDecl (mods : NameSet) (env : Environment) (n : Name) : Bool :=
  match env.getModuleIdxFor? n with
  | none => env.contains n
  | some i => env.header.moduleNames[i.toNat]?.any mods.contains

partial def collectDefs (mods : NameSet) (e : Expr) : StateT (NameSet × Array Name) MetaM Unit := do
  for c in e.getUsedConstants do visit c
where
  visit (c : Name) : StateT (NameSet × Array Name) MetaM Unit := do
    let env ← getEnv
    if (← get).1.contains c || !isProjectDecl mods env c then return
    modify fun (s, a) => (s.insert c, a)
    let some info := env.find? c | return
    if let some s := env.getProjectionStructureName? c then return ← visit s
    let list : StateT (NameSet × Array Name) MetaM Unit := do
      if !isAux c && (← findDeclarationRanges? c).isSome then modify fun (s, a) => (s, a.push c)
    match info with
    | .thmInfo _ => return -- a proof, not part of the meaning
    | .ctorInfo v => visit v.induct
    | .recInfo v => v.all.forM visit
    | .inductInfo v =>
      list
      collectDefs mods v.type
      for k in v.ctors do
        if let some k := env.find? k then collectDefs mods k.type
    | _ =>
      list
      collectDefs mods info.type
      if let some v := info.value? (allowOpaque := true) then collectDefs mods v

/-- The definition as its author wrote it, or Lean's printed value if the source isn't at hand. -/
def defBody (fm : FileMap) (n : Name) : MetaM String := do
  if (← getEnv).getModuleIdxFor? n |>.isNone then
    if let some r ← findDeclarationRanges? n then
      let src := String.Pos.Raw.extract fm.source (fm.ofPosition r.range.pos) (fm.ofPosition r.range.endPos)
      -- `deriving Foo` records only the class name as the source of the instance.
      if src.any Char.isWhitespace then return src
  let info ← getConstInfo n
  let sig := s!"{n} : {← pp info.type}"
  match info with
  | .inductInfo v =>
    let ks ← v.ctors.mapM fun k => return s!"\n| {k} : {← pp (← getConstInfo k).type}"
    return sig ++ String.join ks
  | _ =>
    if let some eqn ← getUnfoldEqnFor? n (nonRec := true) then
      return s!"{sig}\n{← pp (← getConstInfo eqn).type}"
    match info.value? (allowOpaque := true) with
    | some v => return s!"{sig} :=\n{← pp v}"
    | none => return sig

def defTraps (n : Name) : MetaM (Array String) := do
  let info ← getConstInfo n
  let mut found ← traps info.type
  match info with
  | .inductInfo v => for k in v.ctors do found := found ++ (← traps (← getConstInfo k).type)
  | _ =>
    -- The unfolding equation is what the author wrote; the value of a recursive function is compiled.
    if let some eqn ← getUnfoldEqnFor? n (nonRec := true) then
      found := found ++ (← traps (← getConstInfo eqn).type)
    else if let some v := info.value? (allowOpaque := true) then found := found ++ (← traps v)
  return found.map (s!"in the definition of {privateToUserName n}: " ++ ·)

/-! ### Report -/

/-- `sorry` in this theorem itself, including helper lemmas Lean split off from it. -/
partial def hasDirectSorry (env : Environment) (info : ConstantInfo) : Bool :=
  (go info).run' {}
where
  go (info : ConstantInfo) : StateM NameSet Bool := do
    let value := info.value? (allowOpaque := true) |>.getD info.type
    for c in info.type.getUsedConstants ++ value.getUsedConstants do
      if c == ``sorryAx then return true
      if (← get).contains c || !isAux c || (env.getModuleIdxFor? c).isSome then continue
      modify (·.insert c)
      if let some i := env.find? c then if ← go i then return true
    return false

def theoremJ (mods : NameSet) (fm : FileMap) (range : Array Nat) (info : TheoremVal) : MetaM TheoremJ := do
  let directSorry := hasDirectSorry (← getEnv) (.thmInfo info)
  let (_, _, defs) ← (collectDefs mods info.type).run ({}, #[])
  let mut numberTraps ← traps info.type
  for d in defs do
    for t in ← defTraps d do
      unless numberTraps.contains t do numberTraps := numberTraps.push t
  return {
    decl := toString info.name
    statement := ← pp info.type
    range
    axioms := (← collectAxioms info.name).map toString |>.qsort (· < ·)
    directSorry
    -- An unfinished proof can't show that a hypothesis isn't needed.
    unused := ← if directSorry then pure #[] else unusedHyps info.type (← inlineAux info.value)
    contradiction := ← contradiction info.type
    numberTraps
    definitions := ← defs.mapM fun d => do
      let sig ← pp (← getConstInfo d).type
      return { name := toString d, body := ← defBody fm d, description := s!"Lean gives {d} the type {sig}." } }

def check (path : String) (fm : FileMap) (s : Command.State) (headers : MessageLog) : IO Report := do
  let messages := headers.toArray ++ s.messages.toArray
  let mut diagnostics : Array Diag ← messages.mapM fun m => return {
    severity := toString m.severity, message := (← m.data.toString).trimAscii.toString
    line := m.pos.line, column := m.pos.column }
  if messages.any (·.severity == .error) then return { diagnostics, theorems := #[] }
  let env := s.env
  let mods ← projectModules env
  let mut opts : Options := {}
  -- Never let the printer shorten a statement to "⋯" because it is long.
  opts := opts.set `pp.deepTerms true |>.set `pp.maxSteps (1000000 : Nat)
  let ctx : Core.Context := { fileName := path, fileMap := fm, options := opts }
  let runMeta {α} (x : MetaM α) : IO α := return (← x.run'.toIO ctx { env }).1
  let mut thms : Array (Nat × TheoremVal × Array Nat) := #[]
  for (n, info) in env.constants.map₂.toList do
    let .thmInfo v := info | continue
    if isAux n || isReservedName env n || env.isProjectionFn n then continue
    let some r ← runMeta (findDeclarationRanges? n) | continue
    thms := thms.push ((fm.ofPosition r.selectionRange.pos).byteIdx, v,
      #[(fm.ofPosition r.range.pos).byteIdx, (fm.ofPosition r.range.endPos).byteIdx])
  thms := thms.qsort fun (p, a, _) (q, b, _) => p < q || (p == q && a.name.toString < b.name.toString)
  let mut theorems := #[]
  for (p, v, range) in thms do
    let r ← runMeta <| tryCatchRuntimeEx (Except.ok <$> theoremJ mods fm range v)
      fun e => return .error (← e.toMessageData.toString)
    match r with
    | .ok t => theorems := theorems.push t
    | .error e => diagnostics := diagnostics.push {
        severity := "error", message := s!"statement checks failed for {v.name}: {e}"
        line := (fm.toPosition ⟨p⟩).line, column := (fm.toPosition ⟨p⟩).column }
  return { diagnostics, theorems }

end Statement

unsafe def main (args : List String) : IO Unit := do
  let (rich, path) ← match args with
    | ["--rich", path] => pure (true, path)
    | [path] => pure (false, path)
    | _ => throw <| IO.userError "usage: lean --run ProofExtract.lean [--rich] FILE"
  initSearchPath (← findSysroot)
  enableInitializersExecution
  let src ← IO.FS.readFile path
  let ictx := Parser.mkInputContext src path
  let (h, ps, msgs) ← Parser.parseHeader ictx
  let (env, headerMsgs) ← processHeader h {} msgs ictx
  let st := { Command.mkState env headerMsgs {} with infoState.enabled := true }
  let s ← IO.processCommands ictx ps st
  let mut out := #[]
  let state := s.commandState
  unless rich && (headerMsgs.hasErrors || state.messages.hasErrors) do
    for t in state.infoState.trees do out ← walk rich src none none t out
  if rich then
    let report ← Statement.check path ictx.fileMap state headerMsgs
    IO.println ((toJson report).mergeObj (.mkObj [("steps", .arr out)])).compress
  else
    IO.println (Json.arr out).compress
    for m in state.messages.toList do IO.eprintln (← m.toString)
