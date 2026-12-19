import type { ElementType, Key, ReactElement } from 'react';
import { Fragment, jsx as reactJsx, jsxs as reactJsxs } from 'react/jsx-runtime';
import { wrapComponentWithClassName } from './classNameFallthrough';

export { Fragment };
export type * from 'react/jsx-runtime';

export function jsx(type: ElementType, props: unknown, key?: Key): ReactElement {
  return reactJsx(wrapComponentWithClassName(type, props), props, key);
}

export function jsxs(type: ElementType, props: unknown, key?: Key): ReactElement {
  return reactJsxs(wrapComponentWithClassName(type, props), props, key);
}
