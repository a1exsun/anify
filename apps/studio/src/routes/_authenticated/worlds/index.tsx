import z from 'zod'
import { createFileRoute } from '@tanstack/react-router'
import { Worlds } from '@/features/worlds'

const worldsSearchSchema = z.object({
  page: z.number().optional().catch(1),
  pageSize: z.number().optional().catch(10),
  name: z.string().optional().catch(''),
})

export const Route = createFileRoute('/_authenticated/worlds/')({
  validateSearch: worldsSearchSchema,
  component: Worlds,
})
