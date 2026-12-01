export function admission({usagePercent,verified,publicStandardRunner,paidService=false}={}){
 if(paidService===true)return {allowed:false,mode:'hold',reason:'paid-service-requires-owner-approval'};
 if(publicStandardRunner===true&&verified===true)return {allowed:true,mode:'free-public-runner'};
 if(verified!==true||!Number.isFinite(usagePercent)||usagePercent<0)return {allowed:false,mode:'hold',reason:'missing-billing-evidence'};
 if(usagePercent>=95)return {allowed:false,mode:'hold'};
 if(usagePercent>=90)return {allowed:false,mode:'critical-only-headroom-review'};
 if(usagePercent>=80)return {allowed:false,mode:'essential-only-review'};
 if(usagePercent>=60)return {allowed:false,mode:'batch-cache-review'};
 return {allowed:false,mode:'normal-budget-review',reason:'paid-mutation-needs-separate-admission'};
}
