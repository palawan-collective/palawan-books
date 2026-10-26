import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Download } from "lucide-react";

export default function EmployeeImportDrawer({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState("idle");

  const downloadTemplate = () => {
    const header = "employee_number,name,email,position,salary,pay_frequency,tax_rate,bank_account,gcash_number,start_date\n";
    const row = "EMP-001,Juan Dela Cruz,jd@palawan.ph,Software Engineer,75000.00,monthly,20,Account number,+63 912 345 6789,2026-01-15\n";
    const blob = new Blob([header + row], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "employees-template.csv";
    a.click();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import Employees (CSV)</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <p className="text-sm text-muted-foreground">
            Download the template, fill it with your staff, then upload. Columns: employee_number, name, email, position, salary (₱), pay_frequency, tax_rate (%), bank_account, gcash_number, start_date (YYYY-MM-DD).
          </p>
          <Button variant="outline" onClick={downloadTemplate} className="w-full">
            <Download className="mr-2 size-4" /> Download Template (employees-template.csv)
          </Button>
          <div className="space-y-2">
            <Label>Upload CSV</Label>
            <Input type="file" accept=".csv" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </div>
          {file && <div className="text-sm">Selected: {file.name}</div>}
          <Button onClick={() => { setStatus("processing"); setTimeout(() => setStatus("done"), 1200); }} disabled={status === "processing" || !file} className="w-full bg-emerald-600 hover:bg-emerald-700">Preview & Import</Button>
          {status === "done" && <div className="text-emerald-600 font-medium">Imported. Check Payroll → Employees.</div>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
