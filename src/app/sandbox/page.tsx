import { NewInvoiceControl } from "./new-invoice-control";

export const metadata = {
  title: "Harbor",
};

const invoices = [
  { id: "INV-1042", client: "Fieldstone Studio", amount: "$1,280.00", status: "Due" },
  { id: "INV-1041", client: "North Pier Coffee", amount: "$420.00", status: "Paid" },
  { id: "INV-1038", client: "Kite & Co.", amount: "$2,040.00", status: "Draft" },
];

export default function HarborHome() {
  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-2xl font-semibold">Invoices</h3>
          <p className="mt-1 text-sm" style={{ color: "rgb(198, 198, 198)" }}>
            Draft invoices are not visible to clients.
          </p>
        </div>
        <NewInvoiceControl />
      </div>

      <label className="mt-8 block text-sm">
        Filter
        <input
          className="mt-1 block w-full max-w-sm rounded border border-[#ddd4c6] bg-white px-3 py-2 text-sm"
          placeholder="Search clients"
        />
      </label>

      <div className="mt-6 overflow-hidden rounded-lg border border-[#ddd4c6] bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#efe8dc] text-xs uppercase tracking-wide">
            <tr>
              <th className="px-4 py-3">Number</th>
              <th className="px-4 py-3">Client</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {invoices.map((invoice) => (
              <tr key={invoice.id} className="border-t border-[#eee6da]">
                <td className="px-4 py-3 font-medium">{invoice.id}</td>
                <td className="px-4 py-3">{invoice.client}</td>
                <td className="px-4 py-3">{invoice.amount}</td>
                <td className="px-4 py-3">{invoice.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
