import type { Foo } from "./types";
import { a, b as c } from "@/lib/util";
import React, { useState } from "react";

/** A shape. */
export interface Shape {
  area(): number;
}

export type Id = string | number;

export enum Color { Red, Green }

@sealed
export abstract class Animal implements Shape {
  constructor(private readonly name: string, public age?: number) {
    super();
  }
  area(): number { return 0; }
  protected hidden(x: number): void {}
  private static count = 0;
  abstract speak(): string;
}

export function typed<T>(this: Window, { a, b }: Opts, [c]: number[], ...rest: string[]): T {
  return null as T;
}

export const arrow = async <T,>(x: T): Promise<T> => x;

function overload(a: string): void;
function overload(a: number): void;
function overload(a: any): void {}
