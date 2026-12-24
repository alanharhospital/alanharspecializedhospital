'use strict';
const fs=require('fs'),path=require('path');
const {prepareAndConvert}=require('./publisher-image');
const {build}=require('./build-periodic-ads');
class SafePublisherError extends Error {}
// Root must be an isolated checkout for dry-runs; real publication uses its Actions checkout.
async function prepareAdvertisement(root,ad,id,input,{token='',createdAt=new Date().toISOString()}={}){
 if(!/^(?:issue|run)-\d+$/.test(id))throw new SafePublisherError('معرّف طلب النشر غير صالح');
 if(ad.imageFailed)throw new SafePublisherError('الصورة المرسلة غير صالحة أو لم يكتمل رفعها؛ أصلح الصورة قبل إعادة المحاولة. لن تُستبدل تلقائيًا.');
 const key=id.startsWith('issue-')?id.slice(6):id;
 const image=`/ext/media/periodic-ad-${key}.webp`,output=path.join(root,image.slice(1));
 if(fs.existsSync(output))throw new SafePublisherError('اسم الصورة موجود مسبقًا؛ لم نستبدله');
 const dataPath=path.join(root,'ext/periodic-ads.json'),data=JSON.parse(fs.readFileSync(dataPath,'utf8'));
 if(data.items.some(x=>x.id===id))throw new SafePublisherError('هذا الطلب موجود بالفعل؛ راجع حالة نشره لتجنب التكرار');
 const {prepared,imageInfo}=await prepareAndConvert(root,ad.source,input,output,{token,useDefault:ad.useDefault});
 if(prepared.failed)throw new SafePublisherError('تعذر تحميل أو فك الصورة المرسلة؛ لم نستخدم الصورة الافتراضية. راجع الصورة أو الرابط قبل إعادة المحاولة.');
 const description=prepared.fallback?'صورة افتراضية لمستشفى الأنهار التخصصي، مرفقة مع منشور: '+ad.title:ad.description;
 data.items.push({id,date:createdAt.slice(0,10),createdAt,occasionDate:ad.occasionDate,image,title:ad.title,description,...(ad.content?{content:ad.content}:{}),imageInfo,targetPages:ad.targetPages});
 fs.writeFileSync(dataPath,JSON.stringify(data,null,2)+'\n');
 build(root);
 return {image,prepared,imageInfo};
}
module.exports={prepareAdvertisement,SafePublisherError};
