export const metadata = {
  title: "Invoice sent — Harbor",
};

export default function HarborSentPage() {
  return (
    <div className="rounded-lg border border-[#cde3d0] bg-[#f3faf4] p-6">
      <h3 className="text-xl font-semibold">Invoice sent</h3>
      <p className="mt-2 text-sm">
        Harbor emailed the client and marked the invoice as payable.
      </p>
    </div>
  );
}
