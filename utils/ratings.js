// Review theke package ar business rating hisab kori.
// Review save holei porer read-e notun average dekhabe, alada update lagbe na.

import { ObjectId } from "mongodb";

// Review-e serviceId string ba ObjectId, duivabei thakte pare —
// tai query-te duto form-i pathai, jeno kono review bad na jay.
function idForms(idList) {
  const forms = [];
  for (const id of idList) {
    forms.push(id);
    if (ObjectId.isValid(id)) forms.push(new ObjectId(id));
  }
  return forms;
}

function roundRating(total, count) {
  if (!count) return 0;
  return Math.round((total / count) * 10) / 10;
}

// Ekta manager-er sob package-er review mile business rating.
export async function getManagerRating(db, managerId, managerEmail) {
  const serviceFilter = managerEmail
    ? { $or: [{ managerId: managerId }, { managerEmail: managerEmail }] }
    : { managerId: managerId };
  const ownServices = await db.collection("services").find(serviceFilter).toArray();
  const ownServiceIds = ownServices.map((service) => String(service._id));
  if (ownServiceIds.length === 0) return { averageRating: 0, totalReviews: 0 };

  const reviewList = await db
    .collection("reviews")
    .find({ serviceId: { $in: idForms(ownServiceIds) } })
    .toArray();
  let total = 0;
  for (const review of reviewList) total = total + (Number(review.rating) || 0);
  return {
    averageRating: roundRating(total, reviewList.length),
    totalReviews: reviewList.length,
  };
}

// Prottek package-e nijer rating + manager business rating bosai.
export async function addRatingsToServices(db, serviceList) {
  if (!serviceList.length) return serviceList;

  const serviceIds = serviceList.map((service) => String(service._id));
  const reviewList = await db
    .collection("reviews")
    .find({ serviceId: { $in: idForms(serviceIds) } })
    .toArray();

  // Package onujayi total ar count joma kori.
  const ratingByService = {};
  for (const review of reviewList) {
    const key = String(review.serviceId);
    if (!ratingByService[key]) ratingByService[key] = { total: 0, count: 0 };
    ratingByService[key].total += Number(review.rating) || 0;
    ratingByService[key].count += 1;
  }

  // Manager onujayi business rating (cache, ek manager ekbar hisab).
  const ratingByManager = {};
  for (const service of serviceList) {
    const managerKey = service.managerEmail || service.managerId || "";
    if (managerKey && !ratingByManager[managerKey]) {
      ratingByManager[managerKey] = await getManagerRating(
        db,
        service.managerId,
        service.managerEmail
      );
    }
    const own = ratingByService[String(service._id)] || { total: 0, count: 0 };
    const business = ratingByManager[managerKey] || { averageRating: 0, totalReviews: 0 };
    service.averageRating = roundRating(own.total, own.count);
    service.totalReviews = own.count;
    service.businessAverageRating = business.averageRating;
    service.businessTotalReviews = business.totalReviews;
  }
  return serviceList;
}
