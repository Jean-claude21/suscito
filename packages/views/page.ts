import { Condition } from '@kete/base';
import { z } from 'zod';
import { AIMS, onBoard } from './fits.ts';

/** A filter kept at hand on a page, for everyone: what is asked for every day, under its name. */
export const Quick = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(40),
  where: z.array(Condition).min(1).max(20),
});
export type Quick = z.infer<typeof Quick>;

/**
 * A page of an application: a purpose, and what it shows. It holds no record, only where to look: a
 * board, or a model with the views it is seen through.
 */
export const Page = z
  .object({
    id: z.uuid(),
    name: z.string().trim().min(1).max(60),
    aim: z.enum(AIMS),
    /** Out of the menu: a link or a figure may still lead to it. */
    out: z.boolean().default(false),
    model: z.uuid().optional(),
    /** The first is the one it opens on. None: every record. */
    views: z.array(z.uuid()).max(40).default([]),
    board: z.uuid().optional(),
    quick: z.array(Quick).max(12).optional(),
  })
  .refine((p) => (onBoard(p.aim) ? !!p.board : !!p.model), 'shows_nothing');
export type Page = z.infer<typeof Page>;
export type PageInput = z.input<typeof Page>;
