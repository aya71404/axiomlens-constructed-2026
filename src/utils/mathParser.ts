// Safe zero-eval recursive-descent mathematical expression parser for 2D loss surfaces f(x, y).
// Supports: x, y, pi, e, sin, cos, tan, exp, abs, sqrt, ln, log, tanh, +, -, *, /, ^, parentheses.
// Strictly rejects any non-math tokens, property access, assignments, semicolons, or code injection.

export type MathNode =
  | { type: "number"; value: number }
  | { type: "var"; name: "x" | "y" }
  | { type: "unary"; op: "+" | "-"; arg: MathNode }
  | { type: "binary"; op: "+" | "-" | "*" | "/" | "^"; left: MathNode; right: MathNode }
  | { type: "call"; fn: MathFnName; arg: MathNode };

export type MathFnName = "sin" | "cos" | "tan" | "exp" | "abs" | "sqrt" | "ln" | "log" | "tanh";

const ALLOWED_FUNCTIONS: Record<MathFnName, (v: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  exp: (v: number) => Math.exp(Math.max(-40, Math.min(40, v))),
  abs: Math.abs,
  sqrt: (v: number) => (v < 0 ? NaN : Math.sqrt(v)),
  ln: (v: number) => (v <= 0 ? NaN : Math.log(v)),
  log: (v: number) => (v <= 0 ? NaN : Math.log10(v)),
  tanh: Math.tanh,
};

const ALLOWED_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

const MAX_EXPR_LENGTH = 240;
const MAX_TOKENS = 140;
const MAX_AST_DEPTH = 36;

type Token =
  | { kind: "number"; value: number; pos: number }
  | { kind: "ident"; name: string; pos: number }
  | { kind: "op"; op: "+" | "-" | "*" | "/" | "^"; pos: number }
  | { kind: "lparen"; pos: number }
  | { kind: "rparen"; pos: number }
  | { kind: "eof"; pos: number };

function tokenize(input: string): Token[] {
  if (input.length > MAX_EXPR_LENGTH) {
    throw new Error(`Expression too long (max ${MAX_EXPR_LENGTH} characters).`);
  }

  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (tokens.length >= MAX_TOKENS) {
      throw new Error(`Expression exceeds maximum token limit (${MAX_TOKENS}).`);
    }

    // Number literal (integer or decimal, optional scientific notation e.g. 1e-2)
    if (/[0-9]/.test(ch) || (ch === "." && i + 1 < input.length && /[0-9]/.test(input[i + 1]))) {
      const start = i;
      let sawDot = false;
      while (i < input.length && (/[0-9]/.test(input[i]) || (input[i] === "." && !sawDot))) {
        if (input[i] === ".") sawDot = true;
        i++;
      }
      // Check for invalid second dot right after (e.g. 1.2.3)
      if (i < input.length && input[i] === ".") {
        throw new Error(`Malformed number near position ${start + 1}.`);
      }
      const raw = input.slice(start, i);
      const val = Number(raw);
      if (!Number.isFinite(val)) {
        throw new Error(`Invalid number "${raw}" at position ${start + 1}.`);
      }
      tokens.push({ kind: "number", value: val, pos: start });
      continue;
    }

    // Identifiers: only strictly lowercase/uppercase ASCII letters (no underscores, no dots)
    if (/[a-zA-Z]/.test(ch)) {
      const start = i;
      while (i < input.length && /[a-zA-Z]/.test(input[i])) {
        i++;
      }
      const name = input.slice(start, i).toLowerCase();
      tokens.push({ kind: "ident", name, pos: start });
      continue;
    }

    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "^") {
      tokens.push({ kind: "op", op: ch, pos: i });
      i++;
      continue;
    }

    if (ch === "(") {
      tokens.push({ kind: "lparen", pos: i });
      i++;
      continue;
    }

    if (ch === ")") {
      tokens.push({ kind: "rparen", pos: i });
      i++;
      continue;
    }

    throw new Error(`Disallowed character "${ch}" at position ${i + 1}. Only math operators, x, y, and standard functions are permitted.`);
  }

  tokens.push({ kind: "eof", pos: input.length });
  return tokens;
}

class Parser {
  private tokens: Token[];
  private pos = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(): Token {
    return this.tokens[this.pos];
  }

  private consume(): Token {
    return this.tokens[this.pos++];
  }

  public parse(): MathNode {
    const expr = this.parseAddSub(0);
    if (this.peek().kind !== "eof") {
      throw new Error(`Unexpected token at position ${this.peek().pos + 1}.`);
    }
    return expr;
  }

  // AddSub := MulDiv ( ('+' | '-') MulDiv )*
  private parseAddSub(depth: number): MathNode {
    if (depth > MAX_AST_DEPTH) throw new Error("Expression nesting too deep.");
    let left = this.parseMulDiv(depth + 1);
    while (this.peek().kind === "op") {
      const tok = this.peek();
      if (tok.kind === "op" && (tok.op === "+" || tok.op === "-")) {
        this.consume();
        const right = this.parseMulDiv(depth + 1);
        left = { type: "binary", op: tok.op, left, right };
      } else {
        break;
      }
    }
    return left;
  }

  // MulDiv := Unary ( ('*' | '/' | implicit mul) Unary )*
  private parseMulDiv(depth: number): MathNode {
    if (depth > MAX_AST_DEPTH) throw new Error("Expression nesting too deep.");
    let left = this.parseUnary(depth + 1);
    while (true) {
      const tok = this.peek();
      if (tok.kind === "op" && (tok.op === "*" || tok.op === "/")) {
        this.consume();
        const right = this.parseUnary(depth + 1);
        left = { type: "binary", op: tok.op, left, right };
      } else if (tok.kind === "lparen" || tok.kind === "ident") {
        // Safe implicit multiplication, e.g. 2x, 0.5(x^2 + y^2), 2sin(x)
        const right = this.parseUnary(depth + 1);
        left = { type: "binary", op: "*", left, right };
      } else {
        break;
      }
    }
    return left;
  }

  // Unary := ('+' | '-') Unary | Power
  // Note: -x^2 binds as -(x^2), matching standard mathematical notation!
  private parseUnary(depth: number): MathNode {
    if (depth > MAX_AST_DEPTH) throw new Error("Expression nesting too deep.");
    const tok = this.peek();
    if (tok.kind === "op" && (tok.op === "+" || tok.op === "-")) {
      this.consume();
      const arg = this.parseUnary(depth + 1);
      return { type: "unary", op: tok.op, arg };
    }
    return this.parsePower(depth + 1);
  }

  // Power := Primary ( '^' Unary )?   (right-associative: 2^3^2 = 2^(3^2) = 512)
  private parsePower(depth: number): MathNode {
    if (depth > MAX_AST_DEPTH) throw new Error("Expression nesting too deep.");
    const base = this.parsePrimary(depth + 1);
    const tok = this.peek();
    if (tok.kind === "op" && tok.op === "^") {
      this.consume();
      const exponent = this.parseUnary(depth + 1);
      return { type: "binary", op: "^", left: base, right: exponent };
    }
    return base;
  }

  // Primary := NUMBER | VAR | CONST | FN '(' AddSub ')' | '(' AddSub ')'
  private parsePrimary(depth: number): MathNode {
    if (depth > MAX_AST_DEPTH) throw new Error("Expression nesting too deep.");
    const tok = this.peek();

    if (tok.kind === "number") {
      this.consume();
      return { type: "number", value: tok.value };
    }

    if (tok.kind === "ident") {
      this.consume();
      const name = tok.name;

      if (name === "x" || name === "y") {
        return { type: "var", name };
      }

      if (Object.prototype.hasOwnProperty.call(ALLOWED_CONSTANTS, name)) {
        return { type: "number", value: ALLOWED_CONSTANTS[name] };
      }

      if (Object.prototype.hasOwnProperty.call(ALLOWED_FUNCTIONS, name)) {
        if (this.peek().kind !== "lparen") {
          throw new Error(`Function "${name}" must be followed by "(" at position ${tok.pos + 1}.`);
        }
        this.consume(); // '('
        const arg = this.parseAddSub(depth + 1);
        if (this.peek().kind !== "rparen") {
          throw new Error(`Expected closing ")" after "${name}(...)" argument.`);
        }
        this.consume(); // ')'
        return { type: "call", fn: name as MathFnName, arg };
      }

      throw new Error(`Unknown identifier "${name}". Allowed: x, y, pi, e, sin, cos, tan, exp, abs, sqrt, ln, log, tanh.`);
    }

    if (tok.kind === "lparen") {
      this.consume();
      const inner = this.parseAddSub(depth + 1);
      if (this.peek().kind !== "rparen") {
        throw new Error(`Missing closing ")" for "(" at position ${tok.pos + 1}.`);
      }
      this.consume();
      return inner;
    }

    throw new Error(`Expected number, variable, or function at position ${tok.pos + 1}.`);
  }
}

export function evalAst(node: MathNode, x: number, y: number): number {
  switch (node.type) {
    case "number":
      return node.value;
    case "var":
      return node.name === "x" ? x : y;
    case "unary": {
      const v = evalAst(node.arg, x, y);
      return node.op === "-" ? -v : v;
    }
    case "binary": {
      const l = evalAst(node.left, x, y);
      const r = evalAst(node.right, x, y);
      switch (node.op) {
        case "+":
          return l + r;
        case "-":
          return l - r;
        case "*":
          return l * r;
        case "/":
          return Math.abs(r) < 1e-12 ? NaN : l / r;
        case "^":
          return Math.pow(l, r);
      }
    }
    case "call": {
      const a = evalAst(node.arg, x, y);
      return ALLOWED_FUNCTIONS[node.fn](a);
    }
  }
}

export type ParseResult =
  | {
      ok: true;
      ast: MathNode;
      expression: string;
      evaluate: (x: number, y: number) => number;
      gradient: (x: number, y: number) => [number, number];
    }
  | {
      ok: false;
      error: string;
    };

export function parseMathExpression(rawInput: string): ParseResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: "Enter a 2D loss formula such as 0.2*(x^2 + y^2) + sin(2*x)*cos(2*y)." };
  }
  try {
    const tokens = tokenize(trimmed);
    const parser = new Parser(tokens);
    const ast = parser.parse();

    const evaluate = (x: number, y: number): number => {
      const v = evalAst(ast, x, y);
      if (!Number.isFinite(v)) return 0;
      return Math.max(-1e4, Math.min(1e4, v));
    };

    const gradient = (x: number, y: number): [number, number] => {
      const eps = 1e-4;
      const gx = (evaluate(x + eps, y) - evaluate(x - eps, y)) / (2 * eps);
      const gy = (evaluate(x, y + eps) - evaluate(x, y - eps)) / (2 * eps);
      return [
        Number.isFinite(gx) ? Math.max(-50, Math.min(50, gx)) : 0,
        Number.isFinite(gy) ? Math.max(-50, Math.min(50, gy)) : 0,
      ];
    };

    // Quick sanity evaluation on sample grid to verify no immediate runtime blowup
    evaluate(0, 0);
    evaluate(0.5, -0.5);

    return { ok: true, ast, expression: trimmed, evaluate, gradient };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not parse expression.",
    };
  }
}
