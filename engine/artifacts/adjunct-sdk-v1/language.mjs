// Compile a deliberately small synchronous JavaScript profile to an expression tree.
// Gameplay source is data. Evaluation never calls a function supplied by the game.
export const maxSourceBytes = 8192;
const identifier = /^[A-Za-z_$][\w$]*$/;
const reserved = new Set(["__proto__", "constructor", "prototype", "this", "function", "export", "const", "if", "else", "return", "null", "true", "false", "new", "await", "yield", "class", "var", "let", "while", "for", "import", "default", "delete", "void", "super", "switch", "throw", "try", "in", "instanceof", "with", "eval", "arguments", "break", "case", "catch", "continue", "debugger", "do", "extends", "finally", "typeof", "static", "enum", "implements", "interface", "package", "private", "protected", "public"]);
const rank = { "||": 1, "&&": 2, "===": 3, "!==": 3, "<": 4, "<=": 4, ">": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };
const invalid = message => { throw new TypeError(message); };
export function compileHandler(source) {
    if (typeof source !== "string" || new TextEncoder().encode(source).length > maxSourceBytes)
        invalid("Source exceeds 8192 bytes");
    const lexer = /\s+|\/\/[^\n\r]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\\n\r])*"|(?:0|[1-9]\d*)(?:\.\d+)?|[A-Za-z_$][\w$]*|===|!==|=>|&&|\|\||<=|>=|[{}()[\].,:;=!+*/%<>-]/gy;
    const tokens = [], offsets = [];
    let pos = 0;
    while (pos < source.length) {
        const token = lexer.exec(source)?.[0];
        if (!token)
            invalid(`Unsupported JavaScript at character ${pos + 1}`);
        pos = lexer.lastIndex;
        if (!/^\s|^\/\/|^\/\*/.test(token)) {
            tokens.push(token);
            offsets.push(pos - token.length);
        }
        if (tokens.length > 768)
            invalid("Source exceeds 768 tokens");
    }
    let i = 0, depth = 0;
    const peek = () => tokens[i];
    const take = word => peek() === word && (++i > 0);
    const need = word => take(word) || invalid(`Expected ${word} at token ${i + 1}`);
    const name = () => {
        const key = tokens[i++];
        if (!key || !identifier.test(key) || reserved.has(key))
            invalid(`Invalid name at token ${i}`);
        return key;
    };
    const nested = fn => { if (++depth > 32)
        invalid("Source nesting exceeds 32"); const v = fn(); --depth; return v; };
    function list(end, element) {
        const values = [];
        if (!take(end)) {
            do {
                values.push(element());
            } while (take(",") && peek() !== end);
            need(end);
        }
        return values;
    }
    function expr(min = 0) {
        return nested(() => {
            let node;
            if (take("(")) {
                node = expr();
                need(")");
            }
            else if (take("!") || take("-"))
                node = ["unary", tokens[i - 1], expr(7)];
            else if (take("["))
                node = ["array", list("]", () => expr())];
            else if (take("{")) {
                const seen = new Set();
                node = ["object", list("}", () => {
                        const k = name();
                        if (seen.has(k))
                            invalid("Duplicate object key");
                        seen.add(k);
                        return [k, take(":") ? expr() : ["read", k]];
                    })];
            }
            else if (/^(?:"|\d|true$|false$|null$)/.test(peek() ?? ""))
                node = ["literal", JSON.parse(tokens[i++])];
            else
                node = ["read", name()];
            while (take(".")) {
                const field = name();
                if (field === "map" && take("(")) {
                    const param = name();
                    if (/[\n\r\u2028\u2029]/.test(source.slice(offsets[i - 1] + param.length, offsets[i])))
                        invalid("Keep the arrow on the parameter line");
                    need("=>");
                    if (peek() === "{")
                        invalid("Wrap an object returned from map in parentheses");
                    node = ["map", node, param, expr()];
                    need(")");
                }
                else
                    node = ["field", node, field];
            }
            while (Object.hasOwn(rank, peek()) && rank[peek()] >= min) {
                const op = tokens[i++];
                node = ["binary", op, node, expr(rank[op] + 1)];
            }
            return node;
        });
    }
    function stmt() {
        return nested(() => {
            if (take("{")) {
                const body = [];
                while (!take("}"))
                    body.push(stmt());
                return ["block", body];
            }
            if (take("if")) {
                need("(");
                const cond = expr();
                need(")");
                const branch = () => { if (peek() === "const")
                    invalid("Use a block for a conditional declaration"); return stmt(); };
                const yes = branch();
                return ["if", cond, yes, take("else") ? branch() : null];
            }
            if (take("return")) {
                if (/[\n\r\u2028\u2029]/.test(source.slice(offsets[i - 1] + 6, offsets[i])))
                    invalid("Keep the return value on the return line");
                const value = expr();
                need(";");
                return ["return", value];
            }
            if (take("const")) {
                const key = name();
                need("=");
                const v = expr();
                need(";");
                return ["const", key, v];
            }
            invalid(`Unsupported statement at token ${i + 1}`);
        });
    }
    need("export");
    need("function");
    need("onEvent");
    need("(");
    need("{");
    const args = list("}", name);
    if (new Set(args).size !== args.length || args.some(k => !["event", "settings", "state"].includes(k)))
        invalid("Invalid onEvent arguments");
    need(")");
    if (peek() !== "{")
        invalid("Expected a function body");
    const body = stmt();
    if (i !== tokens.length)
        invalid("Only one onEvent export is supported");
    // Lexical binding checks run at import time, including branches that have yet to run.
    function check(node, names) {
        const [tag, a, b, c] = node;
        if (tag === "read" && !names.has(a))
            invalid(`Unknown binding ${a}`);
        if (tag === "block") {
            const inner = new Set(names);
            for (const s of a)
                check(s, inner);
        }
        if (tag === "const") {
            if (names.has(a))
                invalid(`Duplicate binding ${a}`);
            check(b, names);
            names.add(a);
        }
        if (tag === "if") {
            check(a, names);
            check(b, new Set(names));
            if (c)
                check(c, new Set(names));
        }
        if (tag === "return" || tag === "field")
            check(a, names);
        if (tag === "unary")
            check(b, names);
        if (tag === "binary") {
            check(b, names);
            check(c, names);
        }
        if (tag === "map") {
            check(a, names);
            check(c, new Set([...names, b]));
        }
        if (tag === "array")
            for (const v of a)
                check(v, names);
        if (tag === "object")
            for (const [, v] of a)
                check(v, names);
    }
    check(body, new Set(args));
    return (inputs, budget) => {
        const env = new Map(args.map(k => [k, inputs[k]]));
        const spend = () => { if (--budget.left < 0)
            invalid("Step instruction limit exceeded"); };
        function run(node, scope) {
            spend();
            const [tag, a, b, c] = node;
            switch (tag) {
                case "block": {
                    const local = new Map(scope);
                    for (const s of a) {
                        const r = run(s, local);
                        if (r !== undefined)
                            return r;
                    }
                    return;
                }
                case "const":
                    scope.set(a, run(b, scope));
                    return;
                case "if": {
                    const branch = run(a, scope) ? b : c;
                    if (branch)
                        return run(branch, scope);
                    return;
                }
                case "return": return { value: run(a, scope) };
                case "read": return scope.get(a);
                case "literal": return a;
                case "array": return a.map(v => run(v, scope));
                case "object": return Object.fromEntries(a.map(([k, v]) => [k, run(v, scope)]));
                case "field": {
                    const obj = run(a, scope);
                    if (obj === null || obj === undefined)
                        invalid("Cannot read a field of a missing value");
                    if (typeof obj !== "object" || !Object.hasOwn(obj, b))
                        return undefined;
                    return obj[b];
                }
                case "map": {
                    const array = run(a, scope);
                    if (!Array.isArray(array) || array.length > 64)
                        invalid("map requires an array of at most 64 items");
                    return array.map(item => { const local = new Map(scope); local.set(b, item); return run(c, local); });
                }
                case "unary": {
                    const v = run(b, scope);
                    if (a === "!")
                        return !v;
                    if (typeof v !== "number")
                        invalid("Negation requires a number");
                    return -v;
                }
                case "binary": {
                    const l = run(b, scope);
                    if (a === "&&")
                        return l && run(c, scope);
                    if (a === "||")
                        return l || run(c, scope);
                    const r = run(c, scope);
                    if (a === "===")
                        return l === r;
                    if (a === "!==")
                        return l !== r;
                    if (typeof l !== "number" || typeof r !== "number")
                        invalid("Arithmetic and ordering require numbers");
                    const ops = { "+": () => l + r, "-": () => l - r, "*": () => l * r, "/": () => l / r, "%": () => l % r, "<": () => l < r, ">": () => l > r, "<=": () => l <= r, ">=": () => l >= r };
                    const value = ops[a]();
                    if (typeof value === "number" && !Number.isFinite(value))
                        invalid("Non-finite arithmetic result");
                    return value;
                }
            }
        }
        return run(body, env)?.value;
    };
}
