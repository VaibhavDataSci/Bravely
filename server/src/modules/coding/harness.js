// Builds one Java or C++ program from the user's class and our tests. The program only reports what the
// answer returned; whether that is right is decided here on the server, so expected values never enter it.
// Each result line starts with a random marker that arrives on stdin, so printed text cannot pose as a result.
import { readCase } from './problems.js';

const JAVA_TYPES = { 'int': 'int', 'string': 'String', 'bool': 'boolean', 'int[]': 'int[]', 'int[][]': 'int[][]' };
const CPP_TYPES = { 'int': 'int', 'string': 'string', 'bool': 'bool', 'int[]': 'vector<int>', 'int[][]': 'vector<vector<int>>' };

const braces = (value) => (Array.isArray(value) ? `{${value.map(braces).join(',')}}` : JSON.stringify(value));
const javaValue = (type, value) => (type.endsWith('[]') ? `new ${JAVA_TYPES[type]}${braces(value)}` : braces(value));

/** The statements that make one test's call and leave the answer in `bvGot`. */
function callLines(problem, input, lang) {
  const java = lang === 'java';
  const lines = [];
  // C++ answers often take references, so every argument gets a named variable.
  const declare = (types, values) => types.map((type, i) => {
    if (java) return javaValue(type, values[i]);
    const name = `bvA${lines.length}`;
    lines.push(`${CPP_TYPES[type]} ${name} = ${braces(values[i])};`);
    return name;
  }).join(', ');
  const make = (args) => (java ? `${problem.className} bvS = new ${problem.className}(${args});`
    : `${problem.className} bvS${args ? `(${args})` : ''};`);
  const keep = (expr) => `${java ? 'Object' : 'auto'} bvGot = ${expr};`;

  const { args, calls } = readCase(input);
  if (!calls) {
    const passed = declare(problem.params, args);
    lines.push(make(''), keep(`bvS.${problem.method}(${passed})`));
    return lines;
  }
  const made = declare(problem.params, calls[0][1]);
  lines.push(make(made));
  calls.slice(1).forEach(([name, values], i, rest) => {
    const passed = declare(problem.methods[name].params, values);
    const expr = `bvS.${name}(${passed})`;
    lines.push(i === rest.length - 1 ? keep(expr) : `${expr};`);
  });
  return lines;
}

// Real Piston runs Java as one source file and starts the first class in it, so ours goes first and the
// user's code follows. Their imports are moved up, leaving blank lines so line numbers still match.
function javaProgram(problem, code) {
  const imports = [];
  const body = code
    .replace(/^[ \t]*import\s+(?:static\s+)?[\w.]+(?:\.\*)?\s*;/gm, (line) => { imports.push(line.trim()); return ''; })
    .replace(/^[ \t]*package\s+[\w.]+\s*;/gm, '');
  const tests = problem.cases.map(({ input }, i) => `  static void bvTest${i}() {
    try {
      ${callLines(problem, input, 'java').join('\n      ')}
      bvSay("${i} ok " + bvJson(bvGot));
    } catch (Throwable e) { bvSay("${i} err " + bvJson(String.valueOf(e))); }
  }`);
  const head = `import java.util.*;
${imports.join(' ')}
public class BravelyMain {
  static java.io.PrintStream bvOut;
  static String bvMark;
  public static void main(String[] bvArgs) throws Exception {
    bvOut = new java.io.PrintStream(new java.io.FileOutputStream(java.io.FileDescriptor.out), true, "UTF-8");
    System.setOut(bvOut);
    System.setErr(bvOut);
    bvMark = new java.io.BufferedReader(new java.io.InputStreamReader(System.in)).readLine();
    bvSay("start");
    ${problem.cases.map((_, i) => `bvTest${i}();`).join(' ')}
    bvSay("done");
    System.exit(0);
  }
  static void bvSay(String s) { bvOut.print(bvMark + " " + s + "\\n"); bvOut.flush(); }
  static String bvJson(Object v) {
    if (v == null) return "null";
    if (v instanceof CharSequence || v instanceof Character) {
      StringBuilder b = new StringBuilder("\\"");
      for (char c : v.toString().toCharArray()) {
        if (c == '"' || c == '\\\\') b.append('\\\\').append(c);
        else if (c < 32) b.append(String.format("\\\\%c%04x", 'u', (int) c));
        else b.append(c);
      }
      return b.append('"').toString();
    }
    StringJoiner list = new StringJoiner(",", "[", "]");
    if (v.getClass().isArray()) {
      for (int i = 0; i < java.lang.reflect.Array.getLength(v); i++) list.add(bvJson(java.lang.reflect.Array.get(v, i)));
      return list.toString();
    }
    if (v instanceof Iterable) {
      for (Object item : (Iterable<?>) v) list.add(bvJson(item));
      return list.toString();
    }
    return v.toString();
  }
${tests.join('\n')}
}
`;
  return { name: 'Main.java', content: `${head}${body}\n`, userLine: head.split('\n').length };
}

function cppProgram(problem, code) {
  const tests = problem.cases.map(({ input }, i) => `  try {
    ${callLines(problem, input, 'cpp').join('\n    ')}
    bvSay("${i} ok " + bvJson(bvGot));
  } catch (const std::exception& e) { bvSay("${i} err " + bvJson(std::string(e.what()))); }
  catch (...) { bvSay("${i} err " + bvJson(std::string("Your code threw an exception."))); }`);
  const content = `#include <bits/stdc++.h>
#include <unistd.h>
using namespace std;
static std::string bvMark;
static void bvSay(const std::string& s) {
  std::cout.flush();
  std::fflush(stdout);
  std::string line = bvMark + " " + s + "\\n";
  std::fwrite(line.data(), 1, line.size(), stdout);
  std::fflush(stdout);
}
static std::string bvJson(const std::string& v) {
  std::string b = "\\"";
  for (unsigned char c : v) {
    if (c == '"' || c == '\\\\') { b += '\\\\'; b += c; }
    else if (c < 32) { char hex[8]; std::snprintf(hex, sizeof hex, "\\\\u%04x", c); b += hex; }
    else b += c;
  }
  return b + "\\"";
}
static std::string bvJson(const char* v) { return v ? bvJson(std::string(v)) : "null"; }
static std::string bvJson(char v) { return bvJson(std::string(1, v)); }
static std::string bvJson(bool v) { return v ? "true" : "false"; }
template <class T> static typename std::enable_if<std::is_arithmetic<T>::value, std::string>::type bvJson(T v) { return std::to_string(v); }
template <class T> static std::string bvJson(const std::vector<T>& v) {
  std::string b = "[";
  for (size_t i = 0; i < v.size(); i++) { if (i) b += ","; b += bvJson(static_cast<T>(v[i])); }
  return b + "]";
}
#line 1 "solution.cpp"
${code}
#line 1 "harness.cpp"
int main() {
  dup2(1, 2);
  std::setvbuf(stdout, nullptr, _IONBF, 0);
  std::getline(std::cin, bvMark);
  bvSay("start");
${tests.join('\n')}
  bvSay("done");
  std::fflush(stdout);
  _exit(0);
}
`;
  return { name: 'main.cpp', content };
}

export const buildProgram = (problem, lang, code) => (lang === 'java' ? javaProgram : cppProgram)(problem, code.replace(/\r\n?/g, '\n'));
