export function previousCompleteMonth(today){
  const [year,month]=today.split('-').map(Number);
  const end=new Date(Date.UTC(year,month-1,0)).toISOString().slice(0,10);
  return {start:end.slice(0,7)+'-01',end,refundAsOf:today};
}
export function canEditCollectionPeriod(job){
  return job.status==='待执行'&&!job.calculation&&!job.results?.length&&!job.evidence?.length&&!job.resultVersions?.length;
}
