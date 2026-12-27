/** Whether Studio no longer has the draft of this link. Without a connection nobody knows. */
export const isGone = (link: string) => fetch(link, { method: 'HEAD' }).then(({ status }) => status === 404, () => false)
