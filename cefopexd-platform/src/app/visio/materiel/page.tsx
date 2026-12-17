import TestMateriel from "./TestMateriel";

export const metadata = { title: "Tester caméra et micro" };

/* CEFOPEXD LIVE — test du matériel avant une réunion */
export default function MaterielPage() {
  return (
    <div className="lv-page lv-etroit">
      <TestMateriel />
    </div>
  );
}
