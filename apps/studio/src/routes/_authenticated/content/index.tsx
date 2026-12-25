import z from 'zod'
import { createFileRoute, redirect } from '@tanstack/react-router'
import { WorldContent } from '@/features/content'

const contentSearchSchema = z.object({
  dimension: z.string().optional().catch(undefined),
})

export const Route = createFileRoute('/_authenticated/content/')({
  validateSearch: contentSearchSchema,
  beforeLoad: ({ search }) => {
    if (!search.dimension) throw redirect({ to: '/worlds' })
  },
  component: WorldContent,
})
