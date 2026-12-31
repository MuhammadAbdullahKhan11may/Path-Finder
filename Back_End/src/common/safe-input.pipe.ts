import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

const MAX_DEPTH = 20;

/** Refuses input that would only fail later: null characters, which PostgreSQL cannot store, and absurdly deep nesting. */
@Injectable()
export class SafeInputPipe implements PipeTransform {
  transform(value: unknown) {
    // A list instead of recursion, so deep nesting cannot exhaust the stack here.
    const pending: { item: unknown; depth: number }[] = [{ item: value, depth: 0 }];
    for (let next = pending.pop(); next; next = pending.pop()) {
      const { item, depth } = next;
      if (typeof item === 'string' && item.includes('\0')) {
        throw new BadRequestException('Your text contains a hidden character that cannot be saved. Please retype it and try again.');
      }
      if (typeof item !== 'object' || item === null) continue;
      if (depth >= MAX_DEPTH) throw new BadRequestException('The information sent is nested too deeply');
      for (const [key, child] of Object.entries(item)) {
        pending.push({ item: key, depth }, { item: child, depth: depth + 1 });
      }
    }
    return value;
  }
}
