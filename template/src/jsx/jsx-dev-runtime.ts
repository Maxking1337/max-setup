import type { ElementType, Key, ReactElement } from 'react';
import { Fragment, jsxDEV as reactJsxDEV, type JSXSource } from 'react/jsx-dev-runtime';
import { wrapComponentWithClassName } from './classNameFallthrough';

export { Fragment };
export type * from 'react/jsx-dev-runtime';

export function jsxDEV(
  type: ElementType,
  props: unknown,
  key: Key | undefined,
  isStaticChildren: boolean,
  source?: JSXSource,
  self?: unknown
): ReactElement {
  return reactJsxDEV(wrapComponentWithClassName(type, props), props, key, isStaticChildren, source, self);
}
