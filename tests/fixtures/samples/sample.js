// Utility helpers for the demo.
import fs from "fs";
import { join, resolve as res } from "node:path";
import * as helpers from "./helpers.js";
import "./side-effect.js";
const legacy = require("legacy-lib");

/**
 * Adds two numbers.
 * @param {number} a
 */
export function add(a, b = 2, ...rest) {
  return a + b;
}

const double = (x) => x * 2;

export const triple = async x => {
  return x * 3;
};

// A small greeter.
// Says hello.
class Greeter extends Base {
  #secret = 1;
  constructor(name) {
    super();
  }

  /** Greets. */
  greet(greeting = "hi") {
    return greeting;
  }

  static create() {}

  handler = (event) => event;
}

export default class {
  run() {}
}

function Button({ label }) {
  return <button>{label}</button>;
}

function lower() { return <b/>; }

export { add as plus } from "./math.js";
