import * as React from "react";

/** Adresse, die bei Platzmangel zuerst vor dem @ umbricht */
export function Address({ to }: { to?: string | null }) {
	const at = to?.lastIndexOf("@") ?? -1;
	if (!to || at < 1) return <>{to}</>;
	return (
		<>
			{to.slice(0, at)}
			<wbr />
			{to.slice(at)}
		</>
	);
}
