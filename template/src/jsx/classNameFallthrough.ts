import { cloneElement, isValidElement, type ElementType, type ReactElement, type ReactNode } from 'react';

const WRAPPED_SYMBOL = Symbol.for('custom-jsx.classNameFallthrough');

type FunctionComponent = ((props: Record<string, unknown>) => ReactNode) & {
  displayName?: string;
  prototype?: { isReactComponent?: unknown };
  [WRAPPED_SYMBOL]?: FunctionComponent;
};

function mergeClassNames(existing: unknown, incoming: unknown): string | undefined {
  const existingStr = typeof existing === 'string' ? existing.trim() : '';
  const incomingStr = typeof incoming === 'string' ? incoming.trim() : '';

  if (!existingStr) return incomingStr || undefined;
  if (!incomingStr) return existingStr;

  const existingSet = new Set(existingStr.split(/\s+/));
  const extraTokens = incomingStr.split(/\s+/).filter(token => !existingSet.has(token));

  return extraTokens.length > 0 ? `${existingStr} ${extraTokens.join(' ')}` : existingStr;
}

/**
 * Wraps a React function component once (cached via a Symbol on the function)
 * when a `className` prop is passed, merging `props.className` with the root
 * element's existing `className` via `React.cloneElement`.
 */
export function wrapComponentWithClassName(type: ElementType, props: unknown): ElementType {
  if (typeof type !== 'function') {
    return type;
  }

  const fn = type as FunctionComponent;

  // Skip class components; only wrap function components
  if (fn.prototype?.isReactComponent) {
    return type;
  }

  if (typeof props !== 'object' || props === null || !('className' in props)) {
    return type;
  }

  if (fn[WRAPPED_SYMBOL]) {
    return fn[WRAPPED_SYMBOL];
  }

  const WrappedComponent: FunctionComponent = componentProps => {
    const result = fn(componentProps);
    const passedClassName = componentProps.className;

    if (
      typeof passedClassName !== 'string' ||
      passedClassName.trim() === '' ||
      !isValidElement(result) ||
      typeof result.type === 'symbol'
    ) {
      return result;
    }

    const existingClassName = (result.props as { className?: unknown }).className;
    const mergedClassName = mergeClassNames(existingClassName, passedClassName);

    if (!mergedClassName || mergedClassName === existingClassName) {
      return result;
    }

    return cloneElement(result as ReactElement<{ className?: string }>, {
      className: mergedClassName,
    });
  };

  WrappedComponent.displayName = fn.displayName || fn.name || 'Component';

  if (Object.isExtensible(fn)) {
    fn[WRAPPED_SYMBOL] = WrappedComponent;
  }

  return WrappedComponent;
}
